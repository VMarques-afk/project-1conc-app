defmodule OneConc.Agents.Brain do
  @moduledoc """
  O Cérebro: olha para os alunos e para os concursos, decide o que é prioridade e presta contas
  ao administrador. O Gerente executa essas prioridades; os agentes elaboram as questões.
  """
  import Ecto.Query
  alias OneConc.Agents.{Agent, Manager, VirtualStudent}
  alias OneConc.AI.Spend
  alias OneConc.Confirmation
  alias OneConc.Exams.{Attempt, Contests, Question}
  alias OneConc.{Repo, Students}
  alias OneConc.Study.Program

  @doc "Prioridade de cada concurso: situação do edital, alunos que o escolheram e prova próxima."
  def priorities do
    students = students_by_contest()
    today = Students.today()

    Map.new(Contests.list(nil), fn contest ->
      dates = Map.get(students, contest.id, [])
      soon = Enum.count(dates, &(&1 && Date.diff(&1, today) in 0..60))
      base = if contest.status == "aberto", do: 1.0, else: 0.5
      {Manager.slug(contest), base + 4.0 * length(dates) + 4.0 * soon}
    end)
  end

  defp students_by_contest do
    from(p in Students.Profile,
      where: not is_nil(p.target_contest),
      select: {p.target_contest, p.exam_date}
    )
    |> Repo.all()
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  @doc "Tudo o que o painel administrativo mostra."
  def overview do
    used = Spend.requests_today()
    questions = questions_by_agent()
    students = students_by_contest()
    agents = Repo.all(from a in Agent, order_by: [desc: a.priority, asc: a.organ])
    config = Application.fetch_env!(:one_conc, :agents)
    coverage = VirtualStudent.coverage()

    %{
      agents:
        Enum.map(agents, fn agent ->
          agent
          |> Map.take(~w(id name organ board question_format status status_reason paused_until
                         rules rules_version priority daily_requests)a)
          |> Map.merge(%{
            contest_id: "concurso-" <> agent.contest_slug,
            requests_today: Map.get(used, agent.id, 0),
            students: length(Map.get(students, "concurso-" <> agent.contest_slug, [])),
            questions: Map.get(questions, agent.id, %{usable: 0, rejected: 0}),
            gaps: length(Manager.gaps(agent)),
            plan: Program.hours(agent.rules),
            # `nil` para o agente aposentado, que não tem mais plano.
            stock: coverage.contests["concurso-" <> agent.contest_slug]
          })
        end),
      # Concurso sem disciplina reconhecida não tem agente nem prova: alguém precisa corrigir.
      unassigned: unassigned(agents),
      stock: coverage.total,
      spending: %{
        daily_budget_usd: Application.get_env(:one_conc, :ai_daily_budget_usd),
        spent_today_usd: Spend.today_usd(),
        daily_requests: config.daily_requests,
        background_requests: config.background_requests,
        today: Spend.summary(:purpose, 1),
        week: Spend.summary(:purpose, 7),
        models: Spend.summary(:model, 7)
      },
      students: students(),
      confirmation: Confirmation.overview()
    }
  end

  defp unassigned(agents) do
    known = MapSet.new(agents, & &1.contest_slug)

    from(e in "catalog_exam_editais",
      where: e.status in ["aberto", "previsto"],
      select: %{slug: e.slug, title: e.title, organ: e.organ, board: e.board}
    )
    |> Repo.all()
    |> Enum.reject(&(&1.slug in known))
  end

  defp questions_by_agent do
    from(q in Question,
      where: not is_nil(q.agent_id),
      group_by: q.agent_id,
      select:
        {q.agent_id,
         %{
           usable: filter(count(), q.review_status in ^Question.usable_statuses()),
           rejected: filter(count(), q.review_status == "rejeitada")
         }}
    )
    |> Repo.all()
    |> Map.new()
  end

  defp students do
    today = Students.today()

    attempts =
      from a in Attempt,
        where: a.status == "concluida",
        group_by: a.user_id,
        select: %{
          user_id: a.user_id,
          exams: count(),
          average: avg(a.score_percent),
          last_exam_at: max(a.finished_at)
        }

    lessons =
      from l in "lesson_progress",
        where: l.status in ["concluida", "dispensada"],
        group_by: l.user_id,
        select: %{user_id: l.user_id, lessons: count()}

    from(p in Students.Profile,
      left_join: a in subquery(attempts),
      on: a.user_id == p.user_id,
      left_join: l in subquery(lessons),
      on: l.user_id == type(p.user_id, :binary_id),
      order_by: [desc_nulls_last: a.last_exam_at, asc: p.full_name],
      limit: 200,
      select: %{
        id: p.user_id,
        name: p.full_name,
        target: p.target_concurso,
        board: p.board,
        exam_date: p.exam_date,
        daily_minutes: p.daily_minutes,
        exams: coalesce(a.exams, 0),
        average: a.average,
        lessons: coalesce(l.lessons, 0),
        last_exam_at: a.last_exam_at
      }
    )
    |> Repo.all()
    |> Enum.map(fn student ->
      Map.put(student, :days_left, student.exam_date && Date.diff(student.exam_date, today))
    end)
  end
end
