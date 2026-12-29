defmodule OneConc.School.Placement do
  @moduledoc """
  Nivelamento: dez perguntas do banco já conferido, escolhidas uma a uma conforme as respostas.
  Não usa IA. O gabarito só sai no resultado.
  """
  use OneConc.Schema
  import Ecto.Query
  alias OneConc.Confirmation
  alias OneConc.Engine.Irt
  alias OneConc.Exams.{Answer, Question}
  alias OneConc.{Progress, Repo}
  alias OneConc.School.Professor

  schema "placements" do
    field :user_id, :binary_id
    field :subject_id, :string
    field :question_ids, {:array, :binary_id}, default: []
    field :answers, {:array, :map}, default: []
    field :asked_at, :utc_datetime_usec
    field :level, :integer
    field :finished_at, :utc_datetime_usec
    timestamps()
  end

  @size 10
  # Perguntas repetidas do mesmo tópico valem menos: o nível é da matéria inteira.
  @same_topic 0.6
  @max_seconds 600

  def size, do: @size

  @doc "Começa ou retoma o nivelamento de uma disciplina."
  def start(user_id, subject_id) do
    case open(user_id, subject_id) do
      nil ->
        candidates = candidates(user_id, subject_id, [])

        if length(candidates) < @size do
          {:error, :placement_unavailable}
        else
          first = choose(candidates, [], [])

          # Dois cliques ao mesmo tempo não abrem dois testes.
          Repo.insert!(
            %__MODULE__{
              user_id: user_id,
              subject_id: subject_id,
              question_ids: [first.id],
              asked_at: DateTime.utc_now()
            },
            on_conflict: :nothing,
            conflict_target: {:unsafe_fragment, "(user_id, subject_id) where finished_at is null"}
          )

          {:ok, step(open(user_id, subject_id))}
        end

      placement ->
        {:ok, step(placement)}
    end
  end

  defp open(user_id, subject_id) do
    Repo.one(
      from p in __MODULE__,
        where: p.user_id == ^user_id and p.subject_id == ^subject_id and is_nil(p.finished_at)
    )
  end

  @doc "Registra a resposta da pergunta atual. `nil` é \"não sei\"."
  def answer(user_id, id, question_id, option) do
    with {:ok, id} <- Ecto.UUID.cast(id) do
      Repo.transaction(fn ->
        placement =
          Repo.one(
            from p in __MODULE__,
              where: p.id == ^id and p.user_id == ^user_id,
              lock: "for update"
          )

        cond do
          placement == nil -> Repo.rollback(:not_found)
          # Clique repetido ou outra aba: mostra a situação atual, sem contar de novo.
          placement.finished_at != nil -> step(placement)
          List.last(placement.question_ids) != question_id -> step(placement)
          true -> placement |> register(option) |> step()
        end
      end)
    else
      :error -> {:error, :not_found}
    end
  end

  defp register(placement, option) do
    questions = questions(placement)
    question = List.last(questions)

    unless option == nil or Enum.any?(question.options, &(&1["id"] == option)),
      do: Repo.rollback(:invalid_answer)

    now = DateTime.utc_now()

    answers =
      placement.answers ++
        [
          %{
            "option" => option,
            "correct" => option in question.correct_option_ids,
            "seconds" => min(@max_seconds, DateTime.diff(now, placement.asked_at))
          }
        ]

    items = items(questions, answers)

    next =
      if length(answers) < @size,
        do:
          placement.user_id
          |> candidates(placement.subject_id, placement.question_ids)
          |> choose(questions, items)

    if next,
      do:
        update!(placement,
          answers: answers,
          question_ids: placement.question_ids ++ [next.id],
          asked_at: now
        ),
      else: finish(placement, questions, answers, items, now)
  end

  defp finish(placement, questions, answers, items, now) do
    rows =
      for {question, answer} <- Enum.zip(questions, answers) do
        %{
          attempt_uid: Ecto.UUID.generate(),
          client_sync_key: "nivelamento-#{placement.id}:#{question.id}",
          question_id: question.id,
          blueprint_id: "area-#{question.area}",
          subject_id: question.subject_id,
          topic: question.topic_tag,
          keywords: [question.topic_tag],
          difficulty_b: question.difficulty_b,
          discrimination_a: question.discrimination_a,
          guessing_c: Irt.guessing_c(question.question_format),
          word_count: question.word_count,
          time_spent_seconds: answer["seconds"] / 1,
          option_switches: 0,
          selected_option_ids: List.wrap(answer["option"]),
          # "Não sei" conta como não saber: é justamente o que o teste mede.
          is_correct: answer["correct"],
          attempted_at_ms: DateTime.to_unix(now, :millisecond)
        }
      end

    Progress.record(placement.user_id, rows)

    update!(placement,
      answers: answers,
      level: Professor.of_theta(Irt.estimate(items).theta),
      finished_at: now
    )
  end

  # A pergunta que mais revela sobre quem tem a proficiência estimada até aqui.
  defp choose([], _asked, _items), do: nil

  defp choose(candidates, asked, items) do
    theta = Irt.estimate(items).theta
    topics = Enum.frequencies_by(asked, & &1.topic_tag)

    candidates
    |> Enum.shuffle()
    |> Enum.max_by(fn q ->
      Irt.fisher_information(
        theta,
        q.difficulty_b,
        q.discrimination_a,
        Irt.guessing_c(q.question_format)
      ) * :math.pow(@same_topic, Map.get(topics, q.topic_tag, 0))
    end)
  end

  # Questão de agente fica para a prova do concurso dele.
  defp candidates(user_id, subject_id, asked) do
    in_exams =
      from a in Answer,
        join: t in assoc(a, :attempt),
        where: t.user_id == ^user_id and not is_nil(t.started_at),
        select: a.question_id

    seen = asked ++ seen_question_ids(user_id)

    Repo.all(
      from q in Question,
        where:
          q.subject_id == ^subject_id and is_nil(q.agent_id) and not is_nil(q.area) and
            q.review_status in ^Question.usable_statuses() and q.id not in ^seen and
            q.id not in subquery(in_exams)
    )
  end

  @doc "Perguntas que o aluno já viu em nivelamentos: não voltam em provas."
  def seen_question_ids(user_id) do
    Repo.all(from p in __MODULE__, where: p.user_id == ^user_id, select: p.question_ids)
    |> List.flatten()
  end

  defp questions(placement) do
    found =
      from(q in Question, where: q.id in ^placement.question_ids)
      |> Repo.all()
      |> Map.new(&{&1.id, &1})

    Enum.map(placement.question_ids, &Map.fetch!(found, &1))
  end

  defp items(questions, answers) do
    for {q, a} <- Enum.zip(questions, answers) do
      %{
        difficulty_b: q.difficulty_b,
        discrimination_a: q.discrimination_a,
        guessing_c: Irt.guessing_c(q.question_format),
        is_correct: a["correct"]
      }
    end
  end

  # O que vai ao navegador.
  defp step(%{finished_at: nil} = placement) do
    question = placement |> questions() |> List.last()
    Confirmation.request([question])

    %{
      status: "pergunta",
      id: placement.id,
      number: length(placement.question_ids),
      total: @size,
      question: %{
        id: question.id,
        topic: question.topic_tag,
        statement: question.statement,
        options: question.options
      }
    }
  end

  defp step(placement) do
    %{
      status: "resultado",
      id: placement.id,
      level: placement.level,
      level_name: Professor.name(placement.level),
      correct: Enum.count(placement.answers, & &1["correct"]),
      total: length(placement.answers),
      review:
        for {q, a} <- Enum.zip(questions(placement), placement.answers) do
          %{
            id: q.id,
            topic: q.topic_tag,
            statement: q.statement,
            options: q.options,
            selected: a["option"],
            correct_option: hd(q.correct_option_ids),
            correct: a["correct"],
            commentary: q.official_commentary
          }
        end
    }
  end

  defp update!(placement, changes),
    do: placement |> Ecto.Changeset.change(changes) |> Repo.update!()
end
