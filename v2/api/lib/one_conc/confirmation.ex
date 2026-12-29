defmodule OneConc.Confirmation do
  @moduledoc """
  O motor de confirmação do Cérebro. Só ele dá o "carimbo" de um conteúdo, e o carimbo vale para
  uma versão exata: se o texto mudar, a lei sair de vigor ou as regras da matéria mudarem, ele
  cai e a conferência é refeita.

  Por enquanto o motor só OBSERVA: registra o que liberaria e o que bloquearia, sem mudar o que o
  aluno recebe. É provisório, até as outras matérias terem motor e os números mostrarem que ele
  acerta.
  """
  import Ecto.Query
  alias OneConc.AI
  alias OneConc.Catalog.Blueprints
  alias OneConc.Confirmation.{Motors, Result}
  alias OneConc.Exams.Question
  alias OneConc.Repo
  alias OneConc.Workers.ConfirmContent

  @purpose "confirmacao"

  # O carimbo guarda a impressão digital de tudo o que o aluno lê.
  @hash """
  encode(sha256(convert_to(concat_ws('|', q.statement, q.options::text,
    array_to_string(q.correct_option_ids, ','), q.official_commentary), 'UTF8')), 'hex')
  """

  # Último parecer que ainda vale para cada questão das matérias com motor.
  @current """
  with motors as (
    select * from unnest($1::text[], $2::int[]) as m(subject_id, version)
  ), items as materialized (
    select q.id, q.subject_id, q.created_at, m.version, #{@hash} as hash
    from exam_questions q join motors m using (subject_id)
    where q.review_status in ('verificada_auto', 'aprovada')
  ), latest as (
    select i.id, i.subject_id, i.created_at, i.hash, c.released, c.errors
    from items i left join lateral (
      select c.released, c.errors from confirmations c
      where c.kind = 'questao' and c.item_id = i.id and c.content_hash = i.hash
        and c.engine_version = i.version
        and not exists (
          select 1 from knowledge_chunks k where k.id = any(c.chunk_ids) and not k.is_active
        )
      order by c.inserted_at desc limit 1
    ) c on true
  )
  """

  @doc "Aciona o motor para o que está prestes a chegar ao aluno. Não espera a resposta."
  def request(questions) do
    ids =
      for q <- questions, match?({:ok, _motor}, Motors.fetch(q.subject_id)), uniq: true, do: q.id

    if ids != [], do: %{ids: ids} |> ConfirmContent.new() |> Oban.insert!()
    :ok
  end

  @doc "Próximas questões sem carimbo válido, todas da mesma matéria. As pedidas vêm antes."
  def next_batch(limit, ids \\ []) do
    %{rows: rows} =
      Repo.query!(
        @current <>
          """
          , pending as (
            select * from latest
            where released is null and (cardinality($3::uuid[]) = 0 or id = any($3))
          )
          select id, hash from pending
          where subject_id = (select subject_id from pending group by 1 order by random() limit 1)
          order by created_at limit $4
          """,
        versions() ++ [Enum.map(ids, &Ecto.UUID.dump!/1), limit]
      )

    hashes = Map.new(rows, fn [id, hash] -> {Ecto.UUID.cast!(id), hash} end)
    questions = Repo.all(from q in Question, where: q.id in ^Map.keys(hashes))
    Enum.map(questions, &{&1, hashes[&1.id]})
  end

  @doc "Confere um lote de uma só matéria e grava um parecer por questão."
  def confirm([]), do: {:ok, 0}

  def confirm([{%{subject_id: subject_id}, _hash} | _] = batch) do
    {:ok, motor} = Motors.fetch(subject_id)
    subject = Blueprints.subject(subject_id)
    questions = Enum.map(batch, &elem(&1, 0))
    hashes = Map.new(batch, fn {q, hash} -> {q.id, hash} end)

    opts = [
      purpose: @purpose,
      models: questions |> Enum.map(& &1.source_model) |> AI.verifiers()
    ]

    with {:ok, results} <- motor.engine.check(questions, subject, motor, opts) do
      now = DateTime.utc_now()

      rows =
        for {q, result} <- results do
          %{
            id: Ecto.UUID.bingenerate(),
            kind: "questao",
            item_id: Ecto.UUID.dump!(q.id),
            subject_id: subject_id,
            engine: motor.engine |> Module.split() |> List.last(),
            engine_version: motor.version,
            content_hash: hashes[q.id],
            released: Result.released?(result),
            checks: result.checks,
            evidence: result.evidence,
            chunk_ids: Enum.map(result.chunk_ids, &Ecto.UUID.dump!/1),
            errors: result.errors,
            source_model: q.source_model,
            inserted_at: now
          }
        end

      Repo.insert_all("confirmations", rows)
      {:ok, length(rows)}
    end
  end

  @doc "O que o motor achou em cada matéria, para o painel do Cérebro."
  def overview do
    %{rows: rows} =
      Repo.query!(
        @current <>
          """
          select subject_id, count(*), count(released), count(*) filter (where released)
          from latest group by 1 order by 1
          """,
        versions()
      )

    errors = errors_by_subject()

    %{
      subjects:
        for [id, total, checked, released] <- rows do
          %{
            id: id,
            name: Blueprints.subject(id).name,
            total: total,
            checked: checked,
            released: released,
            errors: Map.get(errors, id, [])
          }
        end,
      without_motor: without_motor()
    }
  end

  defp errors_by_subject do
    %{rows: rows} =
      Repo.query!(
        @current <>
          """
          select subject_id, e->>'type', count(*) from latest, unnest(errors) as e
          group by 1, 2 order by 3 desc
          """,
        versions()
      )

    Enum.group_by(rows, &hd/1, fn [_id, type, count] -> %{type: type, count: count} end)
  end

  defp without_motor do
    Repo.all(
      from q in Question,
        where: q.review_status in ^Question.usable_statuses(),
        where: q.subject_id not in ^Map.keys(Motors.all()),
        group_by: q.subject_id,
        order_by: [desc: count()],
        select: {q.subject_id, count()}
    )
    |> Enum.flat_map(fn {id, count} ->
      case Blueprints.subject(id) do
        nil -> []
        subject -> [%{id: id, name: subject.name, total: count}]
      end
    end)
  end

  @doc "Erros recentes da matéria, para quem elabora não repetir."
  def lessons(subject_id) do
    from(c in "confirmations",
      where: c.subject_id == ^subject_id and not c.released,
      order_by: [desc: c.inserted_at],
      limit: 30,
      select: c.errors
    )
    |> Repo.all()
    |> List.flatten()
    # Falta de fonte é problema do acervo, e não de quem escreveu.
    |> Enum.filter(
      &(&1["type"] in ~w(ambigua afirmacao_sem_apoio contradiz_a_lei gabarito_divergente artigo_inexistente
                                      comentario_errado))
    )
    |> Enum.uniq_by(& &1["type"])
    |> Enum.map(&String.slice(&1["detail"], 0, 250))
  end

  defp versions do
    motors = Map.to_list(Motors.all())
    [Enum.map(motors, &elem(&1, 0)), Enum.map(motors, &elem(&1, 1).version)]
  end
end
