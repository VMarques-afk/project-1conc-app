defmodule OneConc.Study.Program do
  @moduledoc """
  O plano de estudos de um concurso, de hoje até a prova.

  Cada agente parte das disciplinas, pesos e tópicos das próprias regras e chega a dois planos:
  o mínimo (fundamentos de tudo) e o máximo (os três níveis de cada tópico). Entre eles, o tempo
  real do aluno decide. O calendário usa a mesma conta da semana da página de Estudos (`Plan`),
  para as duas telas nunca se contradizerem.

  É código comum, sem IA: o plano existe mesmo antes de haver capítulo ou questão do tópico.
  """
  import Ecto.Query
  alias OneConc.Exams.Question
  alias OneConc.Repo
  alias OneConc.School.Lesson
  alias OneConc.Study.Plan

  # Horas de um tópico de peso médio. São estimativas de partida, ainda sem medição com alunos.
  @min_hours 6
  @max_hours 20
  # Tópico leve não some e tópico pesado não engole o plano.
  @factor {0.5, 2.0}
  # Sem data marcada, o plano é montado para um ano.
  @default_days 365

  def default_days, do: @default_days

  @doc """
  Pontos (de cada 100 da prova) e horas mínimas e máximas de cada disciplina e tópico. Recebe
  disciplinas com `id`, `name`, `weight_percent` e `syllabus_topics`.
  """
  def budget(subjects) do
    total = subjects |> Enum.map(& &1.weight_percent) |> Enum.sum()
    count = subjects |> Enum.map(&length(&1.syllabus_topics)) |> Enum.sum()
    {low, high} = @factor

    for subject <- subjects do
      share = subject.weight_percent / total
      topics = length(subject.syllabus_topics)
      factor = (share * count / max(1, topics)) |> max(low) |> min(high)
      {min_hours, max_hours} = {half(@min_hours * factor), half(@max_hours * factor)}

      %{
        id: subject.id,
        name: subject.name,
        points: Float.round(share * 100, 1),
        topics: subject.syllabus_topics,
        topic_min_hours: min_hours,
        topic_max_hours: max_hours,
        min_hours: min_hours * topics,
        max_hours: max_hours * topics
      }
    end
  end

  defp half(hours), do: round(hours * 2) / 2

  @doc "Totais dos dois planos de um agente, a partir das regras dele."
  def hours(rules) do
    budget =
      budget(
        for s <- rules["subjects"],
            do: %{
              id: s["id"],
              name: s["name"],
              weight_percent: s["weight"],
              syllabus_topics: s["topics"]
            }
      )

    %{min: sum(budget, & &1.min_hours), max: sum(budget, & &1.max_hours)}
  end

  @doc """
  Compara o tempo do aluno com os dois planos, descontando as horas já estudadas (`done`, por
  disciplina). `apertado` significa que nem o plano mínimo cabe.
  """
  def load(budget, done, days, daily_minutes) do
    left = fn key -> sum(budget, &max(0.0, &1[key] - Map.get(done, &1.id, 0.0))) end
    {min, max} = {left.(:min_hours), left.(:max_hours)}
    available = days * daily_minutes / 60

    %{
      id:
        cond do
          available < min -> "apertado"
          available < max -> "equilibrado"
          true -> "folgado"
        end,
      available_hours: Float.round(available, 1),
      min: %{hours: min, minutes_per_day: per_day(min, days)},
      max: %{hours: max, minutes_per_day: per_day(max, days)}
    }
  end

  defp per_day(_hours, 0), do: nil
  defp per_day(hours, days), do: ceil(hours * 60 / days)

  defp sum(items, fun), do: items |> Enum.map(fun) |> Enum.sum()

  @doc """
  Cada dia de estudo, de hoje até a véspera da prova, com a fase da semana. Só a semana atual
  insiste nos erros do aluno: as próximas são refeitas conforme ele evolui.
  """
  def calendar(subjects, today, exam_date, daily_minutes, tight?) do
    monday = Date.beginning_of_week(today)
    later = Enum.map(subjects, &Map.put(&1, :weak_topics, []))

    monday
    |> Stream.iterate(&Date.add(&1, 7))
    |> Stream.take_while(&(Date.compare(&1, exam_date) == :lt))
    |> Enum.flat_map(fn week ->
      current? = week == monday
      phase = Plan.phase(Date.diff(exam_date, if(current?, do: today, else: week)), tight?)

      for day <- Plan.week(if(current?, do: subjects, else: later), phase, daily_minutes, week),
          Date.compare(day.date, today) != :lt and Date.compare(day.date, exam_date) == :lt,
          do: Map.put(day, :phase, phase)
    end)
  end

  @doc "Datas dos simulados: cada vez mais próximos conforme a prova chega."
  def exam_dates(first, exam_date) do
    Stream.unfold(first, fn date ->
      if Date.compare(date, exam_date) == :lt,
        do: {date, Date.add(date, Plan.phase(Date.diff(exam_date, date)).exam_every_days)}
    end)
    |> Enum.to_list()
  end

  @doc "O plano pronto para a tela. Os blocos citam o tópico pela posição em `topics`."
  def present(budget, days, exam_dates, done) do
    planned =
      for day <- days, block <- day.blocks, reduce: %{} do
        acc ->
          Map.update(acc, {block.subject_id, block.topic}, block.minutes, &(&1 + block.minutes))
      end

    material = material(Enum.map(budget, & &1.id))

    topics =
      for subject <- budget, topic <- subject.topics do
        key = {subject.id, topic}

        %{
          subject_id: subject.id,
          topic: topic,
          min_hours: subject.topic_min_hours,
          max_hours: subject.topic_max_hours,
          planned_minutes: Map.get(planned, key, 0),
          material: Map.new(material, fn {kind, counts} -> {kind, Map.get(counts, key, 0)} end)
        }
      end

    index = topics |> Enum.with_index() |> Map.new(fn {t, i} -> {{t.subject_id, t.topic}, i} end)

    %{
      subjects:
        for subject <- budget do
          subject
          |> Map.take([:id, :name, :points, :min_hours, :max_hours])
          |> Map.merge(%{
            done_hours: Float.round(Map.get(done, subject.id, 0.0), 1),
            planned_minutes: sum(subject.topics, &Map.get(planned, {subject.id, &1}, 0))
          })
        end,
      topics: topics,
      months: months(days, exam_dates, index)
    }
  end

  defp months(days, exam_dates, index) do
    exams = Enum.frequencies_by(exam_dates, &Date.beginning_of_month/1)

    days
    |> Enum.chunk_by(&Date.beginning_of_month(&1.date))
    |> Enum.map(fn [first | _] = days ->
      month = Date.beginning_of_month(first.date)
      phases = days |> Enum.map(& &1.phase) |> Enum.uniq_by(& &1.id)

      %{
        month: month,
        phases: Enum.map(phases, & &1.label),
        intensity: phases |> Enum.map(& &1.intensity) |> Enum.max(),
        # A divisão entre teoria, questões e revisão é a da fase mais intensa do mês.
        mix: Enum.max_by(phases, & &1.intensity).mix,
        exams: Map.get(exams, month, 0),
        days:
          for day <- days do
            %{
              date: day.date,
              blocks:
                for(
                  b <- day.blocks,
                  do: %{topic: index[{b.subject_id, b.topic}], minutes: b.minutes}
                )
            }
          end
      }
    end)
  end

  # O que já existe para estudar cada tópico. Zero não esvazia o plano: o capítulo é escrito
  # quando o aluno abre o tópico.
  defp material(ids) do
    %{
      chapters:
        from(l in Lesson,
          where: l.is_active and l.subject_id in ^ids,
          group_by: [l.subject_id, l.topic],
          select: {{l.subject_id, l.topic}, count(l.level, :distinct)}
        ),
      questions:
        from(q in Question,
          where: q.subject_id in ^ids and q.review_status in ^Question.usable_statuses(),
          group_by: [q.subject_id, q.topic_tag],
          select: {{q.subject_id, q.topic_tag}, count()}
        ),
      cards:
        from(c in "study_cards",
          where: c.is_active and c.subject_id in ^ids,
          group_by: [c.subject_id, c.topic],
          select: {{c.subject_id, c.topic}, count()}
        )
    }
    |> Map.new(fn {kind, query} -> {kind, query |> Repo.all() |> Map.new()} end)
  end

  @doc "Horas já estudadas por disciplina, medidas pelo cronômetro."
  def done(user_id) do
    from(t in "study_time",
      where: t.user_id == type(^user_id, :binary_id),
      group_by: t.subject_id,
      select: {t.subject_id, sum(t.seconds)}
    )
    |> Repo.all()
    |> Map.new(fn {id, seconds} -> {id, seconds / 3600} end)
  end
end
