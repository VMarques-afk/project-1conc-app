defmodule OneConc.Content.Knowledge do
  @moduledoc "Busca no acervo vigente (texto + significado) para fundamentar as respostas da IA."
  import Ecto.Query
  require Logger
  alias OneConc.{AI, Repo}
  alias OneConc.Catalog.Blueprints

  @doc """
  Combina busca textual e vetorial, só em conteúdo vigente. Se o vetor não puder ser
  calculado, a busca textual continua funcionando.
  """
  def search(subject_name, query, limit) do
    embedding =
      case AI.embed("#{subject_name} #{query}") do
        {:ok, vector} ->
          vector

        {:error, reason} ->
          Logger.warning("Busca sem vetor semântico: #{inspect(reason)}")
          nil
      end

    # Os termos são ligados por OU: perguntas longas raramente contêm todas as palavras.
    sql = """
    with q as (
      select nullif(replace(plainto_tsquery('portuguese', $1)::text, '&', '|'), '')::tsquery as terms
    ), scored as (
      select k.id, k.source_reference, k.content_excerpt,
        coalesce(ts_rank_cd(k.fts_pt, q.terms), 0) as lexical,
        case when $2::text is not null and k.embedding is not null
          then greatest(0, 1 - (k.embedding <=> $2::text::vector)) else 0 end as semantic,
        case when $3 <> '' and k.subject_tag ilike '%' || $3 || '%' then 0.2 else 0 end as subject
      from knowledge_chunks k cross join q
      where k.is_active
    )
    select id, source_reference, content_excerpt from scored
    where lexical > 0 or semantic > 0.45 or subject > 0
    order by 0.45 * lexical + 0.55 * semantic + subject desc
    limit $4
    """

    %{rows: rows} = Repo.query!(sql, [query, embedding, subject_name, limit])

    Enum.map(rows, fn [id, reference, excerpt] ->
      %{id: Ecto.UUID.cast!(id), source_reference: reference, content_excerpt: excerpt}
    end)
  end

  @doc "Conteúdo vigente da área, para a biblioteca do aluno."
  def list_for_area(area) do
    from(k in "knowledge_chunks",
      where: k.is_active,
      order_by: [k.subject_tag, k.topic_tag, k.source_reference],
      limit: 500,
      select: %{
        id: type(k.id, :binary_id),
        subject: k.subject_tag,
        topic: k.topic_tag,
        source_reference: k.source_reference,
        content: k.content_excerpt,
        effective_date: k.effective_date
      }
    )
    |> Repo.all()
    |> Enum.filter(&match?({^area, _subject_id}, Blueprints.classify(&1.subject, area)))
  end

  @doc "Possíveis trechos substituídos por uma norma nova, para o revisor escolher."
  def candidates(terms) do
    query = Enum.join(terms, " ")

    from(k in "knowledge_chunks",
      where:
        k.is_active and
          fragment(
            "? @@ nullif(replace(plainto_tsquery('portuguese', ?)::text, '&', '|'), '')::tsquery",
            k.fts_pt,
            ^query
          ),
      order_by: [
        desc:
          fragment(
            "ts_rank_cd(?, nullif(replace(plainto_tsquery('portuguese', ?)::text, '&', '|'), '')::tsquery)",
            k.fts_pt,
            ^query
          )
      ],
      limit: 8,
      select: %{
        id: type(k.id, :binary_id),
        source_reference: k.source_reference,
        content: k.content_excerpt
      }
    )
    |> Repo.all()
  end

  def insert!(attrs) do
    embedding =
      case AI.embed("#{attrs.source_reference} #{attrs.content_excerpt}") do
        {:ok, vector} -> vector
        {:error, _reason} -> nil
      end

    Repo.query!(
      """
      insert into knowledge_chunks
        (subject_tag, topic_tag, source_reference, content_excerpt, keywords, norm_code, embedding)
      values ($1, $2, $3, $4, $5, $6, $7::text::vector)
      """,
      [
        attrs.subject_tag,
        attrs.topic_tag,
        attrs.source_reference,
        attrs.content_excerpt,
        attrs.keywords,
        attrs.norm_code,
        embedding
      ]
    )

    :ok
  end

  def supersede(ids, norm_title) do
    {count, _} =
      Repo.update_all(
        from(k in "knowledge_chunks",
          where: k.id in type(^ids, {:array, :binary_id}) and k.is_active
        ),
        set: [
          is_active: false,
          superseded_by_norm: norm_title,
          last_verified_at: DateTime.utc_now()
        ]
      )

    count
  end
end
