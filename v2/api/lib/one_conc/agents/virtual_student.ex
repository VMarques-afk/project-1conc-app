defmodule OneConc.Agents.VirtualStudent do
  @moduledoc """
  Os alunos virtuais do Cérebro: um por concurso publicado, cada um seguindo o plano de estudos
  de 12 meses do seu concurso, na frente dos alunos reais. O que falta para ele estudar é criado
  uma vez e fica guardado para todos.

  Não existem como usuários: não têm conta, notas nem respostas. Assim não distorcem a
  dificuldade das questões, os números do painel nem o limite de alunos.
  """
  import Ecto.Query
  alias OneConc.Agents.Brain
  alias OneConc.Exams.{Contests, Question}
  alias OneConc.{Repo, Students}
  alias OneConc.School.{Lesson, Pace, Professor}
  alias OneConc.Study.{Cards, Program}
  alias OneConc.Workers.CreateLesson

  # O capítulo mais completo serve a todos os ritmos.
  @depth "detalhada"
  @daily_minutes 60
  # Assunto que falhou espera um dia, para não travar os seguintes.
  @retry_hours 24
  # Tempo médio de estudo de cada item, em minutos (estimativa).
  @question_minutes 2.5
  @card_minutes 1.5

  @doc "Assuntos na ordem em que os planos os pedem, sem repetir os que concursos dividem."
  def path do
    priorities = Brain.priorities()

    Contests.list(nil)
    |> Enum.sort_by(&{-Map.get(priorities, slug(&1), 1.0), &1.id})
    |> Enum.flat_map(&topics/1)
    |> Enum.uniq()
  end

  defp slug(%{id: "concurso-" <> slug}), do: slug

  @doc "Os assuntos de um concurso, na ordem do plano de estudos dele."
  def topics(contest) do
    today = Students.today()
    subjects = Enum.map(contest.subjects, &Map.merge(&1, %{mastery: nil, weak_topics: []}))
    until = Date.add(today, Program.default_days())

    seen =
      for day <- Program.calendar(subjects, today, until, @daily_minutes, false),
          block <- day.blocks,
          uniq: true,
          do: {block.subject_id, block.topic}

    # Um assunto que o calendário não alcance também precisa de material.
    Enum.uniq(seen ++ all_topics(contest))
  end

  defp all_topics(contest),
    do:
      for(subject <- contest.subjects, topic <- subject.syllabus_topics, do: {subject.id, topic})

  @doc """
  Próximo capítulo a escrever: os fundamentos de todos os assuntos antes do segundo nível.
  `nil` quando não falta nada ou tudo o que falta falhou há pouco.
  """
  def next_chapter do
    skip = MapSet.union(ready(), tried())
    path = path()

    Enum.find_value(1..Professor.top(), fn level ->
      Enum.find_value(path, fn {subject_id, topic} ->
        if {subject_id, topic, level} not in skip,
          do: %{subject_id: subject_id, topic: topic, depth: @depth, level: level}
      end)
    end)
  end

  defp ready do
    from(l in Lesson,
      where: l.is_active and l.depth == @depth,
      where: fragment("?->>'version' = ?", l.content, ^to_string(Lesson.version())),
      select: {l.subject_id, l.topic, l.level}
    )
    |> Repo.all()
    |> MapSet.new()
  end

  defp tried do
    worker = inspect(CreateLesson)
    since = DateTime.add(DateTime.utc_now(), -@retry_hours, :hour)

    from(j in Oban.Job,
      where: j.worker == ^worker and j.inserted_at > ^since,
      where: fragment("?->>'depth' = ?", j.args, @depth),
      select: j.args
    )
    |> Repo.all()
    |> MapSet.new(&{&1["subject_id"], &1["topic"], &1["level"] || 1})
  end

  @doc "Um dos assuntos com menos cards, seguindo a ordem dos planos; `nil` se nenhum precisa."
  def next_cards(batch) do
    path = path()
    stock = path |> Enum.map(&elem(&1, 0)) |> Enum.uniq() |> Cards.stock()
    # Um lote quase nunca rende todos os cards: perto da meta já basta.
    enough = goals().cards - div(batch, 2)

    path
    |> Enum.filter(&(Map.get(stock, &1, 0) < enough))
    |> Enum.sort_by(&div(Map.get(stock, &1, 0), batch))
    |> Enum.take(3)
    |> case do
      [] -> nil
      # Sorteia entre os primeiros: um assunto com problema não trava os outros.
      topics -> Enum.random(topics)
    end
  end

  def goals, do: Application.fetch_env!(:one_conc, :stock_goals)

  @doc "Quanto do material dos planos já está guardado, por concurso e no total."
  def coverage do
    contests = Contests.list(nil)
    counts = counts()

    %{
      total: contests |> Enum.flat_map(&all_topics/1) |> Enum.uniq() |> measure(counts),
      contests: Map.new(contests, &{&1.id, &1 |> all_topics() |> measure(counts)})
    }
  end

  defp counts do
    %{
      chapters:
        from(l in Lesson,
          where: l.is_active,
          group_by: [l.subject_id, l.topic],
          select: {{l.subject_id, l.topic}, count(l.level, :distinct)}
        ),
      questions:
        from(q in Question,
          where: q.review_status in ^Question.usable_statuses(),
          group_by: [q.subject_id, q.topic_tag],
          select: {{q.subject_id, q.topic_tag}, count()}
        ),
      cards:
        from(c in "study_cards",
          where: c.is_active,
          group_by: [c.subject_id, c.topic],
          select: {{c.subject_id, c.topic}, count()}
        )
    }
    |> Map.new(fn {kind, query} -> {kind, query |> Repo.all() |> Map.new()} end)
  end

  defp measure(topics, counts) do
    goals = Map.put(goals(), :chapters, Professor.top())
    total = fn kind -> topics |> Enum.map(&Map.get(counts[kind], &1, 0)) |> Enum.sum() end

    # O que passa da meta em um assunto não esconde a falta em outro.
    filled =
      for topic <- topics, {kind, goal} <- goals do
        min(1.0, Map.get(counts[kind], topic, 0) / goal)
      end

    {chapters, questions, cards} = {total.(:chapters), total.(:questions), total.(:cards)}

    %{
      topics: length(topics),
      chapters: chapters,
      chapters_goal: length(topics) * goals.chapters,
      questions: questions,
      questions_goal: length(topics) * goals.questions,
      cards: cards,
      cards_goal: length(topics) * goals.cards,
      percent: round(Enum.sum(filled) / max(1, length(filled)) * 100),
      hours:
        round(
          (chapters * Pace.minutes(@depth) + questions * @question_minutes + cards * @card_minutes) /
            60
        )
    }
  end
end
