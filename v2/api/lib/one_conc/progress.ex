defmodule OneConc.Progress do
  @moduledoc "Liga as respostas reais do aluno ao motor adaptativo."
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Engine.{Calibration, Decision, ReviewCards}
  alias OneConc.Repo

  defmodule Telemetry do
    @moduledoc false
    use Ecto.Schema
    @primary_key {:attempt_uid, :binary_id, autogenerate: true}
    schema "user_attempt_telemetry" do
      field :user_id, :binary_id
      field :client_sync_key, :string
      field :question_id, :string
      field :blueprint_id, :string
      field :subject_id, :string
      field :topic, :string
      field :keywords, {:array, :string}, default: []
      field :difficulty_b, :float
      field :discrimination_a, :float
      field :guessing_c, :float
      field :word_count, :integer
      field :time_spent_seconds, :float
      field :option_switches, :integer
      field :selected_option_ids, {:array, :string}
      field :is_correct, :boolean
      field :attempted_at_ms, :integer
    end
  end

  @history_limit 2000

  @doc "Grava respostas para o motor. A chave de sincronização impede duplicidade."
  def record(user_id, rows) do
    rows = Enum.map(rows, &Map.put(&1, :user_id, user_id))
    Repo.insert_all(Telemetry, rows, on_conflict: :nothing)
    :ok
  end

  def report(profile, batch_size \\ 6) do
    blueprint = blueprint(profile)

    Decision.evaluate(
      blueprint,
      attempts(profile.user_id, blueprint.id),
      batch_size,
      System.system_time(:millisecond),
      calibration(blueprint.id)
    )
  end

  @doc "Relatório completo e cards de revisão para o painel de evolução."
  def overview(profile) do
    blueprint = blueprint(profile)
    attempts = attempts(profile.user_id, blueprint.id)
    calibration = calibration(blueprint.id)
    now = System.system_time(:millisecond)

    %{
      report: Decision.evaluate(blueprint, attempts, 6, now, calibration),
      cards: blueprint |> ReviewCards.build(attempts, 12, now, calibration) |> with_questions()
    }
  end

  @doc "Situação de cada disciplina do plano de estudos e os erros a corrigir."
  def study(profile, subjects) do
    # O plano pode juntar disciplinas de áreas diferentes, então busca por disciplina.
    blueprint = %{
      id: "plano",
      board: profile.board,
      penalty_factor: Blueprints.for_area(profile.area, profile.board).penalty_factor,
      subjects: subjects
    }

    attempts =
      from(t in Telemetry, where: t.subject_id in ^Enum.map(subjects, & &1.id))
      |> attempts_of(profile.user_id)
      |> Enum.map(&%{&1 | blueprint_id: "plano"})

    calibration = calibration(Enum.map(Blueprints.areas(), &"area-#{&1}"))
    now = System.system_time(:millisecond)

    %{
      states: Decision.evaluate(blueprint, attempts, 6, now, calibration).subject_states,
      corrections:
        blueprint
        |> ReviewCards.build(attempts, 40, now, calibration)
        |> Enum.filter(&(&1.category in ["error_recovery", "strategic_blank"]))
        |> Enum.take(8)
        |> with_questions()
    }
  end

  defp blueprint(profile) do
    profile.area
    |> Blueprints.for_area(profile.board)
    |> Blueprints.restrict(profile.selected_subjects)
  end

  defp attempts(user_id, blueprint_id) do
    attempts_of(from(t in Telemetry, where: t.blueprint_id == ^blueprint_id), user_id)
  end

  defp attempts_of(query, user_id) do
    from(t in query,
      where: t.user_id == ^user_id,
      order_by: [desc: t.attempted_at_ms],
      limit: @history_limit
    )
    |> Repo.all()
    |> Enum.map(fn row ->
      row
      |> Map.take(
        ~w(question_id blueprint_id subject_id topic keywords difficulty_b discrimination_a
                     guessing_c word_count time_spent_seconds option_switches is_correct)a
      )
      |> Map.put(:timestamp, row.attempted_at_ms)
    end)
  end

  # Só usa tópicos com amostra mínima, para não expor nem superestimar poucos alunos.
  defp calibration(blueprint_ids) do
    query =
      from a in "topic_collective_aggregates",
        where: a.blueprint_id in ^List.wrap(blueprint_ids) and a.answered_attempts >= 5,
        select: %{
          subject_id: a.subject_id,
          topic: a.topic,
          answered_attempts: a.answered_attempts,
          empirical_accuracy: fragment("?::float8 / ?", a.correct_attempts, a.answered_attempts),
          mean_prior_b: a.sum_prior_b / a.total_attempts,
          mean_discrimination_a: a.sum_discrimination_a / a.total_attempts,
          mean_guessing_c: a.sum_guessing_c / a.total_attempts,
          mean_word_count: a.sum_word_count / a.total_attempts,
          median_time_seconds:
            fragment(
              "(select percentile_cont(0.5) within group (order by s) from unnest(?) s)",
              a.recent_times_seconds
            )
        }

    query |> Repo.all() |> Calibration.build_map()
  end

  defp with_questions(cards) do
    ids = for card <- cards, {:ok, id} <- [Ecto.UUID.cast(card.question_id)], do: id

    questions =
      from(q in OneConc.Exams.Question, where: q.id in ^ids)
      |> Repo.all()
      |> Map.new(&{&1.id, &1})

    Enum.map(cards, fn card ->
      case Map.get(questions, card.question_id) do
        nil ->
          Map.merge(card, %{statement: nil, correct_answer: nil, commentary: nil})

        question ->
          Map.merge(card, %{
            statement: question.statement,
            correct_answer: OneConc.Exams.answer_text(question),
            commentary: question.official_commentary
          })
      end
    end)
  end
end
