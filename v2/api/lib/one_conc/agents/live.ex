defmodule OneConc.Agents.Live do
  @moduledoc """
  Retrato do momento para o administrador: o que cada motor está fazendo, o que o banco guarda e o
  que foi buscado fora. Só lê e não usa IA, por isso pode ser pedido a cada poucos segundos.
  """
  import Ecto.Query
  alias OneConc.Agents.Classroom
  alias OneConc.AI
  alias OneConc.AI.Spend
  alias OneConc.Exams.Question
  alias OneConc.{Repo, Students}

  @engines [
    {"ManageAgents", "Gerente", "Divide a verba e pausa quem produz mal"},
    {"StockQuestions", "Motor de questões", "Abastece o banco de questões"},
    {"StockCards", "Motor de cards", "Cria cards de estudo"},
    {"StockLessons", "Organizador de capítulos", "Escolhe os próximos capítulos"},
    {"CreateLesson", "Escritor de capítulos", "Escreve, confere e revisa"},
    {"ConfirmContent", "Motor de confirmação", "Compara questões com a fonte"},
    {"EmbedLibrary", "Leitor do acervo", "Prepara os textos para a busca"},
    {"SyncLaws", "Atualizador de leis", "Busca leis no Planalto e teses no STJ"},
    {"LawPulse", "Vigia de leis novas", "Consulta o Senado"},
    {"FetchNews", "Jornal", "Busca notícias oficiais"},
    {"WeeklyScout", "Buscador semanal", "Procura editais e materiais"},
    {"PrepareExam", "Montador de provas", "Prepara a prova pedida pelo aluno"}
  ]

  @tables [
    {"knowledge_chunks", "Leis e acervo"},
    {"exam_questions", "Questões"},
    {"lessons", "Capítulos"},
    {"study_cards", "Cards"},
    {"confirmations", "Conferências"},
    {"ai_usage_events", "Registro de uso da IA"},
    {"oban_jobs", "Histórico dos motores"}
  ]

  def snapshot do
    %{
      now: DateTime.utc_now(),
      engines: engines(),
      running: running(),
      recent: recent(),
      classroom: Classroom.snapshot(),
      database: database(),
      inside: inside(),
      outside: outside(),
      spending: %{
        budget_usd: Application.get_env(:one_conc, :ai_daily_budget_usd),
        today_usd: Spend.today_usd(),
        last_call_at: last_ai_call(),
        # Recusas seguidas costumam ser limite ou crédito no Google, e não defeito nosso.
        refused_last_hour: refused_last_hour(),
        last_refusal: AI.last_refusal()
      }
    }
  end

  defp engines do
    since = midnight()

    rows =
      from(j in Oban.Job,
        where: j.inserted_at >= ^since or j.state in ["available", "scheduled", "executing"],
        group_by: j.worker,
        select:
          {j.worker,
           %{
             done: filter(count(), j.state == "completed"),
             # Os motores cancelam a própria rodada quando não há o que fazer ou a verba acabou.
             idle: filter(count(), j.state == "cancelled"),
             failed: filter(count(), j.state in ["discarded", "retryable"]),
             running: filter(count(), j.state == "executing"),
             last_at: max(j.attempted_at)
           }}
      )
      |> Repo.all()
      |> Map.new()

    empty = %{done: 0, idle: 0, failed: 0, running: 0, last_at: nil}

    for {worker, name, role} <- @engines do
      rows
      |> Map.get("OneConc.Workers." <> worker, empty)
      |> Map.merge(%{id: worker, name: name, role: role})
    end
  end

  defp running do
    from(j in Oban.Job, where: j.state == "executing", order_by: j.attempted_at, limit: 20)
    |> Repo.all()
    |> Enum.map(
      &%{id: &1.id, engine: name(&1.worker), about: about(&1.args), at: &1.attempted_at}
    )
  end

  defp recent do
    from(j in Oban.Job,
      where: j.state in ["completed", "discarded"],
      # Roda a cada minuto e esconderia o resto.
      where: j.worker != "OneConc.Workers.ExpireAttempts",
      order_by: [desc: j.id],
      limit: 12
    )
    |> Repo.all()
    |> Enum.map(
      &%{
        id: &1.id,
        engine: name(&1.worker),
        about: about(&1.args),
        ok: &1.state == "completed",
        at: &1.completed_at || &1.discarded_at
      }
    )
  end

  defp name("OneConc.Workers." <> worker) do
    case List.keyfind(@engines, worker, 0) do
      {_id, name, _role} -> name
      nil -> worker
    end
  end

  defp name(worker), do: worker

  # Só o assunto: os argumentos podem ter identificadores de alunos.
  defp about(%{"topic" => topic}) when is_binary(topic), do: topic
  defp about(_args), do: nil

  defp database do
    %{rows: [[total]]} = Repo.query!("select pg_database_size(current_database())")

    tables =
      for {table, label} <- @tables do
        %{rows: [[bytes, rows]]} =
          Repo.query!("select pg_total_relation_size('#{table}'), count(*) from #{table}")

        %{id: table, label: label, bytes: bytes, rows: rows}
      end

    %{bytes: total, tables: tables}
  end

  # Quanto do que já está guardado é aproveitado.
  defp inside do
    %{rows: [[active, laws, precedents, searchable, used]]} =
      Repo.query!("""
      with used as (
        select unnest(chunk_ids) id from lessons where is_active
        union select unnest(chunk_ids) from study_cards where is_active
      )
      select count(*), count(distinct k.law_id) filter (where k.law_id <> 'stj-temas'),
        count(*) filter (where k.law_id = 'stj-temas'), count(k.embedding),
        count(*) filter (where k.id in (select id from used))
      from knowledge_chunks k where k.is_active
      """)

    questions =
      Repo.one(
        from q in Question,
          where: q.review_status in ^Question.usable_statuses() and q.origin == "ia",
          select: %{
            total: count(),
            sourced: filter(count(), fragment("cardinality(?) > 0", q.source_references))
          }
      )

    searches =
      Repo.one(
        from e in "ai_usage_events",
          where: e.inserted_at >= ^midnight() and like(e.model, "%embedding%"),
          where: e.purpose != "acervo",
          select: count()
      )

    %{
      excerpts: active,
      laws: laws,
      precedents: precedents,
      searchable: searchable,
      used: used,
      searches_today: searches,
      questions: questions.total,
      questions_with_source: questions.sourced
    }
  end

  defp outside do
    since = midnight()

    sites =
      Repo.all(
        from c in "external_calls",
          where: c.inserted_at >= ^since,
          group_by: c.host,
          order_by: [desc: count()],
          select: %{
            host: c.host,
            calls: count(),
            failures: filter(count(), not c.ok),
            bytes: type(sum(c.bytes), :integer),
            last_at: type(max(c.inserted_at), :utc_datetime_usec)
          }
      )

    ai =
      Repo.one(
        from e in "ai_usage_events",
          where: e.inserted_at >= ^since,
          select: %{calls: count(), failures: filter(count(), not e.ok)}
      )

    %{sites: sites, ai: ai}
  end

  defp last_ai_call do
    Repo.one(
      from e in "ai_usage_events",
        where: e.ok,
        select: type(max(e.inserted_at), :utc_datetime_usec)
    )
  end

  defp refused_last_hour do
    since = DateTime.add(DateTime.utc_now(), -1, :hour)

    Repo.one(
      from e in "ai_usage_events",
        where: e.inserted_at >= ^since,
        select: %{calls: count(), refused: filter(count(), not e.ok)}
    )
  end

  # O dia é o de Brasília, como no resto do sistema.
  defp midnight, do: Students.today() |> DateTime.new!(~T[03:00:00.000000])
end
