defmodule OneConc.Content.Review do
  @moduledoc "Conteúdo encontrado pela IA, aguardando decisão humana."
  use OneConc.Schema

  schema "content_reviews" do
    field :kind, :string
    field :external_id, :string
    field :title, :string
    field :source_url, :string
    field :payload, :map, default: %{}
    field :status, :string, default: "pendente"
    field :reviewed_by, :binary_id
    field :reviewed_at, :utc_datetime_usec
    timestamps()
  end
end

defmodule OneConc.Content.Reviews do
  @moduledoc """
  Fila de revisão. Nada que a IA escreve sobre leis, editais ou materiais chega ao aluno
  antes de um administrador aprovar.
  """
  import Ecto.Query
  alias OneConc.Agents.Manager
  alias OneConc.Content.{Knowledge, Review}
  alias OneConc.Repo

  def known_ids(kind) do
    Repo.all(from r in Review, where: r.kind == ^kind, select: r.external_id) |> MapSet.new()
  end

  @doc "Coloca na fila; repetir a mesma norma ou edital não cria duplicata."
  def enqueue!(attrs), do: Repo.insert!(struct!(Review, attrs), on_conflict: :nothing)

  def pending do
    from(r in Review, where: r.status == "pendente", order_by: [asc: r.inserted_at], limit: 100)
    |> Repo.all()
    |> Enum.map(fn review ->
      candidates =
        if review.kind == "lei",
          do:
            Knowledge.candidates(
              list(review.payload["topics"]) ++ list(review.payload["keywords"])
            ),
          else: []

      Map.put(Map.from_struct(review), :superseded_candidates, candidates)
    end)
  end

  @doc "Aprova com o texto final do revisor, que pode ter corrigido o rascunho da IA."
  def approve(admin_id, id, payload, superseded_ids) do
    decide(admin_id, id, "aprovada", fn review ->
      payload = if is_map(payload), do: Map.merge(review.payload, payload), else: review.payload
      publish(review, payload, superseded_ids)
      payload
    end)
  end

  def reject(admin_id, id), do: decide(admin_id, id, "rejeitada", & &1.payload)

  defp decide(admin_id, id, status, fun) do
    with {:ok, id} <- Ecto.UUID.cast(id) do
      Repo.transaction(fn ->
        case Repo.one(from r in Review, where: r.id == ^id, lock: "for update") do
          nil ->
            Repo.rollback(:not_found)

          %{status: "pendente"} = review ->
            review
            |> Ecto.Changeset.change(
              payload: fun.(review),
              status: status,
              reviewed_by: admin_id,
              reviewed_at: DateTime.utc_now()
            )
            |> Repo.update!()

          _decided ->
            Repo.rollback(:already_reviewed)
        end
      end)
    else
      :error -> {:error, :not_found}
    end
  end

  defp publish(%{kind: "lei"} = review, payload, superseded_ids) do
    require_text(payload, ~w(subject topic content summary newRule))

    ids =
      for id <- list(superseded_ids) do
        case Ecto.UUID.cast(id) do
          {:ok, uuid} -> uuid
          :error -> Repo.rollback(:invalid_content)
        end
      end

    Knowledge.supersede(ids, review.title)
    insert_chunk(review, payload, review.title)

    Repo.query!(
      """
      insert into legislative_daily_alerts
        (norm_identifier, norm_title, official_url, affected_subject_tags, affected_topics,
         affected_keywords, change_summary_ptbr, previous_rule_summary, new_rule_summary, published_at_ms)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      """,
      [
        review.external_id,
        review.title,
        review.source_url,
        [payload["subject"]],
        [payload["topic"]],
        list(payload["keywords"]),
        payload["summary"],
        payload["previousRule"],
        payload["newRule"],
        payload["publishedAtMs"] || DateTime.to_unix(review.inserted_at, :millisecond)
      ]
    )
  end

  defp publish(%{kind: "material"} = review, payload, _ids) do
    require_text(payload, ~w(subject topic content sourceReference))
    insert_chunk(review, payload, payload["sourceReference"])
  end

  defp publish(%{kind: "edital"} = review, payload, _ids) do
    require_text(payload, ~w(organ board status track))
    year = payload["examYear"]

    unless is_integer(year) and payload["status"] in ~w(aberto previsto historico),
      do: Repo.rollback(:invalid_content)

    # O texto pode vir só com nomes ou também com peso e tópicos do edital.
    subjects =
      for item <- list(payload["subjects"]), is_binary(item) or is_map(item) do
        if is_binary(item),
          do: %{"name" => item},
          else: Map.take(item, ~w(name weightPercent syllabusTopics))
      end

    Repo.query!(
      """
      insert into catalog_exam_editais
        (slug, title, organ, board, exam_year, status, source_url, content_hash,
         requirements_summary, blueprint_json, category_track)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      """,
      [
        review.external_id,
        review.title,
        payload["organ"],
        payload["board"],
        year,
        payload["status"],
        review.source_url,
        :crypto.hash(:sha256, review.external_id) |> Base.encode16(case: :lower),
        payload["requirements"],
        %{subjects: subjects},
        payload["track"]
      ]
    )

    # Concurso novo já nasce com o agente exclusivo dele.
    Manager.sync()
  end

  defp insert_chunk(review, payload, reference) do
    Knowledge.insert!(%{
      subject_tag: payload["subject"],
      topic_tag: payload["topic"],
      source_reference: reference,
      content_excerpt: payload["content"],
      keywords: list(payload["keywords"]),
      norm_code: if(review.kind == "lei", do: review.external_id)
    })
  end

  defp require_text(payload, keys) do
    Enum.each(keys, fn key ->
      value = payload[key]
      unless is_binary(value) and String.trim(value) != "", do: Repo.rollback(:invalid_content)
    end)
  end

  defp list(value) when is_list(value), do: value
  defp list(_value), do: []
end
