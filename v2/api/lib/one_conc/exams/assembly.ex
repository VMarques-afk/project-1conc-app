defmodule OneConc.Exams.Assembly do
  @moduledoc """
  Escolhe as questões de uma prova. O treino orientativo segue o plano do motor
  adaptativo; as demais provas seguem os pesos do edital.
  """
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.{Answer, Question}
  alias OneConc.{Agents, Progress, Repo}
  alias OneConc.School.Placement

  @repeat_after_days 45
  @level_difficulty %{"iniciante" => -0.8, "intermediario" => 0.0, "avancado" => 0.8}

  @doc "Quantas questões de cada disciplina a prova precisa."
  def targets(profile, %{kind: "orientativa"} = slot) do
    for item <- Progress.report(profile, slot.question_count).next_batch_plan do
      %{
        subject_id: item.subject_id,
        subject_name: item.subject_name,
        topic: item.topic,
        count: item.question_count,
        difficulty_b: item.target_difficulty_b,
        directive: item.pedagogical_directive
      }
    end
  end

  # Prova de concurso: disciplinas e pesos vêm do edital, não da área nem das escolhas.
  def targets(profile, %{subjects: subjects} = slot),
    do: to_targets(subjects, slot, Map.get(@level_difficulty, profile.level, 0.0))

  def targets(profile, slot) do
    blueprint = Blueprints.for_area(slot.area, slot.board)

    # Prova oficial e diagnóstico cobrem o edital inteiro; o treino livre respeita as escolhas.
    blueprint =
      if slot.kind == "nao_oficial",
        do: Blueprints.restrict(blueprint, profile.selected_subjects),
        else: blueprint

    difficulty =
      if slot.kind == "avaliativa_real",
        do: 0.4,
        else: Map.get(@level_difficulty, profile.level, 0.0)

    to_targets(blueprint.subjects, slot, difficulty)
  end

  defp to_targets(subjects, slot, difficulty) do
    subjects
    |> allocate(slot.question_count)
    |> Enum.map(fn {subject, count} ->
      %{
        subject_id: subject.id,
        subject_name: subject.name,
        topic: nil,
        count: count,
        difficulty_b: difficulty,
        directive: "explore_initial_baseline"
      }
    end)
  end

  @doc "Distribui `total` vagas pelos pesos (maiores restos), somando exatamente `total`."
  def allocate(subjects, total) do
    weight = subjects |> Enum.map(& &1.weight_percent) |> Enum.sum()

    shares =
      Enum.map(subjects, fn subject ->
        exact = subject.weight_percent / weight * total
        {subject, trunc(exact), exact - trunc(exact)}
      end)

    left = total - (shares |> Enum.map(&elem(&1, 1)) |> Enum.sum())

    extra =
      shares
      |> Enum.sort_by(&elem(&1, 2), :desc)
      |> Enum.take(left)
      |> MapSet.new(&elem(&1, 0).id)

    for {subject, base, _rest} <- shares,
        count = if(MapSet.member?(extra, subject.id), do: base + 1, else: base),
        count > 0,
        do: {subject, count}
  end

  @doc "Disciplinas que podem completar a prova."
  def scope(%{subjects: subjects}), do: Enum.map(subjects, & &1.id)
  def scope(slot), do: Enum.map(Blueprints.for_area(slot.area, nil).subjects, & &1.id)

  @doc "Busca no banco e devolve as questões e o que ainda falta gerar."
  def pick(targets, attempt) do
    seen = seen_question_ids(attempt.user_id)
    agent = Agents.for_slot(attempt.slot_id)

    {picked, missing} =
      Enum.reduce(targets, {[], []}, fn target, {picked, missing} ->
        exclude = seen ++ Enum.map(picked, & &1.id)

        found =
          query(attempt, agent, [target.subject_id], exclude)
          |> for_target(target, attempt.board, agent)
          |> Repo.all()

        gap = target.count - length(found)
        missing = if gap > 0, do: [%{target | count: gap} | missing], else: missing
        {picked ++ found, missing}
      end)

    {picked, Enum.reverse(missing)}
  end

  @doc """
  Completa com questões de outras disciplinas da prova. As já vistas são o último recurso:
  só entram com `repeat: true`, depois das inéditas.
  """
  def fill(picked, attempt, scope, opts) do
    missing = attempt.question_count - length(picked)

    if missing <= 0 do
      picked
    else
      seen = seen_question_ids(attempt.user_id)
      exclude = Enum.map(picked, & &1.id)
      exclude = if opts[:repeat], do: exclude, else: exclude ++ seen

      extra =
        attempt
        |> query(Agents.for_slot(attempt.slot_id), scope, exclude)
        |> order_by([q], [q.id in ^seen, fragment("random()")])
        |> limit(^missing)
        |> Repo.all()

      picked ++ extra
    end
  end

  # Exclusividade: questão de um agente só entra na prova do próprio concurso. O banco geral e
  # as questões de provas reais completam enquanto o agente forma o banco dele.
  defp query(attempt, agent, subject_ids, exclude) do
    allowed =
      if agent,
        do: dynamic([q], is_nil(q.agent_id) or q.agent_id == ^agent.id),
        else: dynamic([q], is_nil(q.agent_id))

    from q in Question,
      where: ^allowed,
      where:
        q.subject_id in ^subject_ids and q.question_format == ^attempt.question_format and
          q.review_status in ^Question.usable_statuses() and q.id not in ^exclude
  end

  defp for_target(query, target, board, agent) do
    topic = target.topic || ""

    # Primeiro as questões próprias do concurso e as reais da mesma banca.
    first =
      if agent,
        do:
          dynamic(
            [q],
            not is_nil(q.agent_id) or
              (q.origin == "prova_real" and fragment("upper(?) = ?", q.board, ^board))
          ),
        else: dynamic([q], fragment("upper(?) = ?", q.board, ^board))

    from q in query,
      order_by: ^[desc: first],
      order_by: [
        desc: fragment("upper(?) = ?", q.board, ^board),
        desc: q.topic_tag == ^topic,
        asc: fragment("round(abs(? - ?)::numeric, 1)", q.difficulty_b, ^target.difficulty_b),
        asc: fragment("random()")
      ],
      limit: ^target.count
  end

  # Só conta prova iniciada: quem desiste antes disso não chegou a ver as questões.
  defp seen_question_ids(user_id) do
    since = DateTime.add(DateTime.utc_now(), -@repeat_after_days, :day)

    Repo.all(
      from a in Answer,
        join: t in assoc(a, :attempt),
        where: t.user_id == ^user_id and t.started_at > ^since,
        distinct: true,
        select: a.question_id
    ) ++ Placement.seen_question_ids(user_id)
  end
end
