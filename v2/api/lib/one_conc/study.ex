defmodule OneConc.Study do
  @moduledoc "Reúne tudo o que a página de estudos mostra, sempre com dados reais do aluno."
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.{Attempt, Contests, Slots}
  alias OneConc.{Progress, Repo, Students}
  alias OneConc.School.Books
  alias OneConc.Study.{Cards, Plan, Program}

  @history 20
  @days_of_time 14
  @max_seconds_per_ping 300
  @max_seconds_per_day 16 * 3600

  def overview(profile) do
    today = Students.today()
    contest = contest(profile)
    base = subjects(profile, contest)
    ids = Enum.map(base, & &1.id)
    days_left = days_left(profile, today)
    phase = Plan.phase(days_left, load(profile, base, days_left).id == "apertado")
    %{measured: measured, corrections: corrections, missed: missed} = measure(profile, base)

    %{
      today: today,
      contest: contest && Map.take(contest, ~w(id organ role board status)a),
      contests: contests(profile),
      exam_date: profile.exam_date,
      days_left: days_left,
      daily_minutes: profile.daily_minutes,
      phase: phase,
      subjects: Enum.map(measured, &Map.drop(&1, [:syllabus_topics, :weak_topics, :area])),
      week: Plan.week(measured, phase, profile.daily_minutes, Date.beginning_of_week(today)),
      next_exam: next_exam(profile, contest, phase, today),
      history: history(profile.user_id, ids),
      time: time(profile.user_id, today),
      corrections: corrections,
      missed_cards: Enum.take(missed, 8)
    }
  end

  @doc """
  O plano completo, de hoje até a prova: os planos mínimo e máximo do agente do concurso, o que
  cabe no tempo do aluno e o calendário. Com `contest_id`, mostra o plano de outro concurso sem
  mudar a escolha do aluno.
  """
  def program(profile, contest_id \\ nil) do
    with {:ok, contest} <- preview(profile, contest_id) do
      today = Students.today()
      base = subjects(profile, contest)
      days_left = days_left(profile, today)
      exam_date = Date.add(today, days_left || Program.default_days())
      budget = Program.budget(base)
      done = Program.done(profile.user_id)
      load = load(profile, base, days_left)
      %{measured: measured} = measure(profile, base)

      days =
        Program.calendar(
          measured,
          today,
          exam_date,
          profile.daily_minutes,
          load.id == "apertado"
        )

      phase = Plan.phase(days_left)
      exams = Program.exam_dates(next_exam(profile, contest, phase, today).date, exam_date)

      {:ok,
       budget
       |> Program.present(days, exams, done)
       |> Map.merge(%{
         today: today,
         contest: contest && Map.take(contest, ~w(id organ role board status)a),
         mine: (contest && contest.id) == profile.target_contest,
         contests: contests(profile),
         # A data do aluno, que pode já ter passado, e a usada no plano.
         exam_date: profile.exam_date,
         plan_until: exam_date,
         assumed_date: days_left == nil,
         days: Date.diff(exam_date, today),
         daily_minutes: profile.daily_minutes,
         load: load
       })}
    end
  end

  defp preview(profile, nil), do: {:ok, contest(profile)}
  defp preview(_profile, contest_id), do: Contests.fetch(contest_id)

  defp load(profile, subjects, days_left) do
    subjects
    |> Program.budget()
    |> Program.load(
      Program.done(profile.user_id),
      days_left || Program.default_days(),
      profile.daily_minutes
    )
  end

  defp contests(profile),
    do: Enum.map(Contests.list(profile.area), &Map.take(&1, ~w(id organ role board area)a))

  # Junta às disciplinas o que o aluno já mostrou saber, em provas e em cards.
  defp measure(profile, base) do
    ids = Enum.map(base, & &1.id)
    %{states: states, corrections: corrections} = Progress.study(profile, base)
    states = Map.new(states, &{&1.subject_id, &1})
    cards = Cards.counts(profile.user_id, ids)
    missed = Cards.missed(profile.user_id, ids)
    weak = weak_topics(corrections, missed)

    measured =
      Enum.map(base, fn subject ->
        state = states[subject.id]
        measured? = state.answered_count > 0

        Map.merge(subject, %{
          mastery: if(measured?, do: state.normalized_mastery),
          retention: if(measured?, do: state.retention_r),
          stability_days: if(measured?, do: state.memory_stability_days),
          needs_review: state.needs_spaced_review,
          answered_count: state.answered_count,
          weak_topics:
            for(
              {id, topic} <- weak,
              id == subject.id,
              topic in subject.syllabus_topics,
              do: topic
            ),
          cards:
            Map.get(cards, subject.id, %{total: 0, due: 0, learned: 0, reviewed: 0, strength: nil})
        })
      end)

    %{measured: measured, corrections: corrections, missed: missed}
  end

  # Tópicos com mais erros primeiro.
  defp weak_topics(corrections, missed) do
    (corrections ++ missed)
    |> Enum.frequencies_by(&{&1.subject_id, &1.topic})
    |> Enum.sort_by(fn {_topic, errors} -> -errors end)
    |> Enum.map(&elem(&1, 0))
  end

  def deck(profile, subject_id) do
    ids = subject_ids(profile)
    Cards.deck(profile.user_id, if(subject_id in ids, do: [subject_id], else: ids))
  end

  def rate_card(profile, card_id, rating),
    do: Cards.rate(profile.user_id, card_id, rating, days_left(profile, Students.today()))

  @doc "Soma tempo de estudo. O navegador envia aos poucos, para nada se perder ao fechar a página."
  def add_time(profile, subject_id, seconds) when is_integer(seconds) and seconds > 0 do
    if subject_id in subject_ids(profile) or Books.base_subject(subject_id) != nil do
      Repo.query!(
        """
        insert into study_time (user_id, day, subject_id, seconds) values ($1, $2, $3, $4)
        on conflict (user_id, day, subject_id)
        do update set seconds = least($5, study_time.seconds + $4)
        """,
        [
          Ecto.UUID.dump!(profile.user_id),
          Students.today(),
          subject_id,
          min(seconds, @max_seconds_per_ping),
          @max_seconds_per_day
        ]
      )

      :ok
    else
      {:error, :not_found}
    end
  end

  def add_time(_profile, _subject_id, _seconds), do: {:error, :not_found}

  @doc "Disciplinas do edital escolhido; sem concurso, as da área (ou as marcadas pelo aluno)."
  def subjects(profile, contest \\ nil) do
    case contest || contest(profile) do
      nil ->
        profile.area
        |> Blueprints.for_area(profile.board)
        |> Blueprints.restrict(profile.selected_subjects)
        |> Map.fetch!(:subjects)

      %{subjects: subjects} ->
        subjects
    end
    # A ordem fixa mantém a cor de cada disciplina na tela.
    |> Enum.sort_by(&{-&1.weight_percent, &1.id})
  end

  defp subject_ids(profile), do: profile |> subjects() |> Enum.map(& &1.id)

  @doc "Concurso escolhido pelo aluno, se ainda existir."
  def contest(%{target_contest: nil}), do: nil

  def contest(%{target_contest: id}) do
    case Contests.fetch(id) do
      {:ok, contest} -> contest
      _removed -> nil
    end
  end

  @doc "Dias até a prova; `nil` sem data marcada ou com a data já passada."
  def days_left(%{exam_date: nil}, _today), do: nil

  def days_left(%{exam_date: date}, today) do
    days = Date.diff(date, today)
    if days >= 0, do: days
  end

  defp next_exam(profile, contest, phase, today) do
    slot =
      contest ||
        Enum.find(Slots.list(profile.area, profile.board), &(&1.kind == "orientativa"))

    last =
      Repo.one(
        from a in Attempt,
          where: a.user_id == ^profile.user_id and a.status == "concluida",
          select: max(a.finished_at)
      )

    date =
      if last,
        do: last |> Students.brasilia_date() |> Date.add(phase.exam_every_days),
        else: today

    date = Enum.max([date, today], Date)
    %{slot_id: slot.id, title: slot.title, date: date, days: Date.diff(date, today)}
  end

  # Só provas com pelo menos uma disciplina do plano: outra área distorceria a curva.
  defp history(user_id, subject_ids) do
    from(a in Attempt,
      where: a.user_id == ^user_id and a.status == "concluida",
      where:
        fragment(
          "exists (select 1 from exam_answers x join exam_questions q on q.id = x.question_id where x.attempt_id = ? and q.subject_id = any(?))",
          a.id,
          ^subject_ids
        ),
      order_by: [desc: a.finished_at],
      limit: @history,
      select: map(a, ~w(id slot_id title finished_at score_percent correct_count question_count)a)
    )
    |> Repo.all()
    |> Enum.reverse()
  end

  defp time(user_id, today) do
    since = Date.add(today, 1 - @days_of_time)

    rows =
      Repo.all(
        from t in "study_time",
          where: t.user_id == type(^user_id, :binary_id) and t.day >= ^since,
          select: {t.day, t.subject_id, t.seconds}
      )

    totals = Enum.reduce(rows, %{}, fn {day, _, s}, acc -> Map.update(acc, day, s, &(&1 + s)) end)

    %{
      days:
        for(day <- Date.range(since, today), do: %{date: day, seconds: Map.get(totals, day, 0)}),
      today: for({^today, subject_id, s} <- rows, do: %{subject_id: subject_id, seconds: s})
    }
  end
end
