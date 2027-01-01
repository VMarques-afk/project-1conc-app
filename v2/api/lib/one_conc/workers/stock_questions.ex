defmodule OneConc.Workers.StockQuestions do
  @moduledoc """
  Abastece o banco de questões aos poucos, a partir do acervo, para as provas abrirem na hora.
  O Gerente decide qual agente trabalha; uma parte dos lotes vai para o banco geral das áreas.

  Cada tarefa gera um lote e agenda a próxima. Se a IA recusar (cota esgotada, por exemplo),
  a corrente para, e o agendamento periódico tenta de novo mais tarde.
  """
  use Oban.Worker,
    queue: :stock,
    max_attempts: 1,
    unique: [period: :infinity, states: [:available, :scheduled]]

  import Ecto.Query
  require Logger
  alias OneConc.AI
  alias OneConc.Agents.{Manager, VirtualStudent}
  alias OneConc.AI.{QuestionGenerator, Spend}
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.{Question, Trends}
  alias OneConc.Repo

  @batch 10
  @pause_seconds 5
  # Um lote em cada quatro vai para o banco geral (diagnóstico e treinos da área).
  @general_share 0.25

  @impl true
  def timeout(_job), do: :timer.minutes(14)

  @impl true
  def perform(_job) do
    %{target: target, daily_batches: limit} = Application.fetch_env!(:one_conc, :question_stock)

    if AI.configured?() and Spend.background_room?() and batches_today() < limit,
      do: work(gaps(target), Manager.next_task()),
      # Só lotes que deram certo terminam como concluídos e contam no limite diário.
      else: {:cancel, "nada a abastecer agora"}
  end

  defp work([], nil), do: {:cancel, "nada a abastecer agora"}
  defp work([], task), do: agent_batch(task)
  defp work(gaps, nil), do: general_batch(gaps)

  defp work(gaps, task),
    do: if(:rand.uniform() < @general_share, do: general_batch(gaps), else: agent_batch(task))

  # Sorteia entre as mais vazias: uma disciplina com problema não trava as outras.
  defp general_batch(gaps) do
    gap = gaps |> Enum.take(3) |> Enum.random()
    subject = Blueprints.subject(gap.subject_id)

    restock(subject, emptiest_topic(subject, gap.format), %{
      board: board(gap.format),
      question_format: gap.format,
      purpose: "questoes"
    })
  end

  defp agent_batch({agent, gap}) do
    restock(Blueprints.subject(gap.subject_id), agent_topic(agent, gap.subject_id), %{
      board: agent.board,
      question_format: agent.question_format,
      agent: agent,
      purpose: "questoes"
    })
  end

  # O tópico com menos questões em relação ao quanto ele tende a cair. Quem já chegou à meta dos
  # planos espera os outros.
  defp agent_topic(agent, subject_id) do
    counts =
      from(q in usable(),
        where: q.agent_id == ^agent.id and q.subject_id == ^subject_id,
        group_by: q.topic_tag,
        select: {q.topic_tag, count()}
      )
      |> Repo.all()
      |> Map.new()

    goal = VirtualStudent.goals().questions
    subject = Enum.find(agent.rules["subjects"], &(&1["id"] == subject_id))

    %{
      board: agent.board,
      organ: agent.organ,
      subjects: [
        %{
          id: subject["id"],
          name: subject["name"],
          weight_percent: subject["weight"],
          syllabus_topics: subject["topics"]
        }
      ]
    }
    |> Trends.forecast()
    |> Map.fetch!(:topics)
    |> Enum.min_by(fn topic ->
      count = Map.get(counts, topic.topic, 0)
      {count >= goal, count / max(topic.share, 0.1)}
    end)
    |> Map.fetch!(:topic)
  end

  @doc "Disciplinas do banco geral abaixo da meta, das mais vazias para as mais cheias."
  def gaps(target) do
    counts = counts()
    demand = demand()

    area_cells()
    |> Enum.map(fn {subject_id, format} = cell ->
      %{subject_id: subject_id, format: format, count: Map.get(counts, cell, 0)}
    end)
    |> Enum.filter(&(&1.count < target))
    # Completa a primeira dezena de todas antes da segunda, começando pelo que os alunos usam.
    |> Enum.sort_by(fn gap ->
      wanted? = {Blueprints.subject(gap.subject_id).area, gap.format} in demand
      {div(gap.count, 10), not wanted?, gap.count}
    end)
  end

  defp restock(subject, topic, context) do
    target = %{
      subject_id: subject.id,
      topic: topic,
      count: @batch,
      difficulty_b: Enum.random([-0.8, 0.0, 0.4, 0.8]),
      directive: "explore_initial_baseline"
    }

    case QuestionGenerator.generate(target, context) do
      {:ok, [_ | _] = questions} ->
        Logger.info("Banco abastecido: #{length(questions)} questões de #{subject.name}")
        continue()

      # Resposta malformada ou bloqueada é passageira: segue para outro lote.
      {:error, :invalid_ai_response} ->
        Logger.warning("Lote descartado (#{subject.name}): resposta inválida da IA")
        continue()

      other ->
        Logger.warning("Banco não abastecido (#{subject.name}): #{inspect(other)}")
        {:cancel, "lote não gerado"}
    end
  end

  defp continue do
    %{} |> new(schedule_in: @pause_seconds) |> Oban.insert!()
    :ok
  end

  defp board("true_false_penalty"), do: "CEBRASPE"
  defp board(_format), do: Enum.random(Blueprints.boards() -- ["CEBRASPE"])

  defp area_cells do
    for area <- Blueprints.areas(),
        subject <- Blueprints.for_area(area, nil).subjects,
        format <- ["multiple_choice_5", "true_false_penalty"],
        do: {subject.id, format}
  end

  defp demand do
    from(p in OneConc.Students.Profile, distinct: true, select: {p.area, p.board})
    |> Repo.all()
    |> MapSet.new(fn {area, board} -> {area, Blueprints.question_format(board)} end)
  end

  defp counts do
    from(q in usable(),
      where: is_nil(q.agent_id),
      group_by: [q.subject_id, q.question_format],
      select: {{q.subject_id, q.question_format}, count()}
    )
    |> Repo.all()
    |> Map.new()
  end

  defp emptiest_topic(subject, format) do
    counts =
      from(q in usable(),
        where:
          q.subject_id == ^subject.id and q.question_format == ^format and is_nil(q.agent_id),
        group_by: q.topic_tag,
        select: {q.topic_tag, count()}
      )
      |> Repo.all()
      |> Map.new()

    Enum.min_by(subject.syllabus_topics, &Map.get(counts, &1, 0))
  end

  defp usable, do: from(q in Question, where: q.review_status in ^Question.usable_statuses())

  defp batches_today do
    midnight = DateTime.new!(Date.utc_today(), ~T[00:00:00.000000])
    worker = inspect(__MODULE__)

    Repo.aggregate(
      from(j in Oban.Job,
        where: j.worker == ^worker and j.state == "completed" and j.completed_at >= ^midnight
      ),
      :count
    )
  end
end
