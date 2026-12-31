defmodule OneConc.Agents.Manager do
  @moduledoc """
  O Gerente: cria um agente exclusivo para cada concurso publicado, mantém as regras em dia,
  divide a verba diária conforme as prioridades do Cérebro e pausa quem produz mal.

  É código comum, sem IA: administrar não gasta nada e o resultado é sempre explicável.
  """
  import Ecto.Query
  alias OneConc.Agents.{Agent, Brain, Rules, VirtualStudent}
  alias OneConc.AI.Spend
  alias OneConc.Exams.{Assembly, Contests, Question}
  alias OneConc.Repo

  @recent_runs 5
  @min_drafted 30
  @min_approval 0.3
  @quality_pause_hours 24
  @min_reviewed 10
  @max_human_rejection 0.3

  @doc "Rodada completa da administração. Pode ser repetida à vontade."
  def run do
    sync()
    supervise()
    distribute(Brain.priorities())
    :ok
  end

  # --- Contratação e regras -----------------------------------------------------------------

  @doc "Um agente por concurso publicado; o que saiu do catálogo é aposentado."
  def sync do
    contests = Contests.list(nil)
    known = Agent |> Repo.all() |> Map.new(&{&1.contest_slug, &1})

    for contest <- contests, do: hire(known[slug(contest)], contest)

    current = MapSet.new(contests, &slug/1)

    for {slug, agent} <- known, slug not in current, agent.status != "aposentado" do
      update!(agent,
        status: "aposentado",
        status_reason: "O concurso saiu do catálogo ativo.",
        paused_until: nil,
        daily_requests: 0
      )
    end

    :ok
  end

  def slug(%{id: "concurso-" <> slug}), do: slug

  defp hire(nil, contest) do
    now = DateTime.utc_now()

    # Duas rodadas ao mesmo tempo não criam dois agentes.
    Repo.insert!(
      struct!(
        Agent,
        Map.merge(identity(contest), %{contest_slug: slug(contest), released_at: now})
      ),
      on_conflict: :nothing,
      conflict_target: :contest_slug
    )
  end

  defp hire(agent, contest) do
    identity = identity(contest)

    changes =
      if identity.rules == agent.rules,
        do: identity,
        else: Map.put(identity, :rules_version, agent.rules_version + 1)

    changes = if agent.status == "aposentado", do: Map.merge(changes, released()), else: changes
    update!(agent, Map.to_list(changes))
  end

  defp identity(contest) do
    %{
      name: "Agente #{contest.organ} · #{contest.board}",
      organ: contest.organ,
      board: contest.board,
      question_format: contest.question_format,
      rules: Rules.build(contest)
    }
  end

  # --- Qualidade ----------------------------------------------------------------------------

  defp supervise do
    now = DateTime.utc_now()

    for agent <- Repo.all(from a in Agent, where: a.status in ["ativo", "pausado"]) do
      cond do
        agent.status == "pausado" and agent.paused_until != nil and
            DateTime.compare(agent.paused_until, now) != :gt ->
          release!(agent)

        agent.status == "pausado" ->
          :ok

        rejected_by_people?(agent) ->
          pause!(agent, "Muitas questões rejeitadas na revisão humana.", nil)

        low_approval?(agent) ->
          pause!(
            agent,
            "Poucas questões passaram na conferência automática.",
            DateTime.add(now, @quality_pause_hours, :hour)
          )

        true ->
          :ok
      end
    end
  end

  defp low_approval?(agent) do
    runs =
      Repo.all(
        from r in "exam_agent_runs",
          where: r.agent_id == type(^agent.id, :binary_id) and r.inserted_at > ^agent.released_at,
          order_by: [desc: r.id],
          limit: @recent_runs,
          select: {r.drafted, r.approved}
      )

    drafted = runs |> Enum.map(&elem(&1, 0)) |> Enum.sum()
    approved = runs |> Enum.map(&elem(&1, 1)) |> Enum.sum()
    drafted >= @min_drafted and approved / drafted < @min_approval
  end

  defp rejected_by_people?(agent) do
    {reviewed, rejected} =
      Repo.one(
        from q in Question,
          where: q.agent_id == ^agent.id and q.reviewed_at > ^agent.released_at,
          select: {count(), filter(count(), q.review_status == "rejeitada")}
      )

    reviewed >= @min_reviewed and rejected / reviewed > @max_human_rejection
  end

  def record_run(agent_id, subject_id, drafted, approved) do
    Repo.insert_all("exam_agent_runs", [
      %{
        agent_id: Ecto.UUID.dump!(agent_id),
        subject_id: subject_id,
        drafted: drafted,
        approved: approved,
        inserted_at: DateTime.utc_now()
      }
    ])

    :ok
  end

  # --- Verba --------------------------------------------------------------------------------

  @doc "Divide os pedidos do dia entre os agentes ativos, na proporção das prioridades."
  def distribute(priorities) do
    budget = Application.fetch_env!(:one_conc, :agents).daily_requests

    shares =
      for agent <- Repo.all(Agent) do
        priority = Map.get(priorities, agent.contest_slug, 1.0)
        # Banco cheio não precisa de verba: ela vai para quem ainda tem o que produzir.
        working? = agent.status == "ativo" and gaps(agent) != []

        %{
          id: agent.id,
          agent: agent,
          priority: priority,
          weight_percent: if(working?, do: priority, else: 0.0)
        }
      end

    allocated =
      case Enum.filter(shares, &(&1.weight_percent > 0)) do
        [] ->
          %{}

        working ->
          working |> Assembly.allocate(budget) |> Map.new(fn {s, count} -> {s.id, count} end)
      end

    for share <- shares do
      update!(share.agent,
        priority: share.priority,
        daily_requests: Map.get(allocated, share.id, 0)
      )
    end

    :ok
  end

  @doc "Próximo trabalho: o agente ativo com mais verba sobrando e a disciplina mais vazia dele."
  def next_task do
    used = Spend.requests_today()

    from(a in Agent, where: a.status == "ativo" and a.daily_requests > 0)
    |> Repo.all()
    # Cada lote gasta pelo menos dois pedidos: elaborar e conferir.
    |> Enum.filter(&(Map.get(used, &1.id, 0) + 2 <= &1.daily_requests))
    |> Enum.sort_by(&{Map.get(used, &1.id, 0) / &1.daily_requests, -&1.priority})
    |> Enum.find_value(fn agent ->
      with [gap | _] <- gaps(agent), do: {agent, gap}, else: ([] -> nil)
    end)
  end

  @doc "Disciplinas do edital em que o agente ainda não tem questões próprias suficientes."
  def gaps(agent) do
    counts =
      from(q in Question,
        where: q.agent_id == ^agent.id and q.review_status in ^Question.usable_statuses(),
        group_by: q.subject_id,
        select: {q.subject_id, count()}
      )
      |> Repo.all()
      |> Map.new()

    for subject <- agent.rules["subjects"],
        target = target(agent, subject),
        count = Map.get(counts, subject["id"], 0),
        count < target do
      %{subject_id: subject["id"], count: count, target: target}
    end
    |> Enum.sort_by(&(&1.count / &1.target))
  end

  # Três provas inteiras sem repetir questão, e o bastante para cada assunto do plano de estudos.
  defp target(agent, subject) do
    total = agent.rules["subjects"] |> Enum.map(& &1["weight"]) |> Enum.sum()
    exams = ceil(subject["weight"] / total * Contests.question_count() * 3)
    max(exams, length(subject["topics"]) * VirtualStudent.goals().questions)
  end

  # --- Comandos do administrador ------------------------------------------------------------

  def set_status(id, action) when action in ["pausar", "reativar"] do
    with {:ok, id} <- Ecto.UUID.cast(id), %Agent{} = agent <- Repo.get(Agent, id) do
      case {action, agent.status} do
        {"pausar", "ativo"} -> {:ok, pause!(agent, "Pausado por um administrador.", nil)}
        {"reativar", "pausado"} -> {:ok, release!(agent)}
        _no_change -> {:ok, agent}
      end
    else
      _none -> {:error, :not_found}
    end
  end

  def set_status(_id, _action), do: {:error, :not_found}

  defp pause!(agent, reason, until),
    do:
      update!(agent,
        status: "pausado",
        status_reason: reason,
        paused_until: until,
        daily_requests: 0
      )

  defp release!(agent), do: update!(agent, Map.to_list(released()))

  defp released,
    do: %{
      status: "ativo",
      status_reason: nil,
      paused_until: nil,
      released_at: DateTime.utc_now()
    }

  defp update!(agent, changes), do: agent |> Ecto.Changeset.change(changes) |> Repo.update!()
end
