defmodule OneConc.Content.Knowledge do
  @moduledoc "Busca no acervo vigente (texto + significado) para fundamentar as respostas da IA."
  import Ecto.Query
  require Logger
  alias OneConc.{AI, Repo}
  alias OneConc.Catalog.Blueprints
  alias OneConc.Content.{Laws, Overruled}

  # Medido com o acervo real: trechos certos ficam acima de 0,66; assuntos sem relação, abaixo de 0,61.
  @min_similarity 0.62

  @doc """
  Combina busca textual e vetorial, só em conteúdo vigente. Sem o vetor da pergunta ou do
  trecho, valem as palavras. Um artigo citado pelo número, como "art. 121 do CP", vem primeiro.
  """
  def search(subject_name, query, limit, meta \\ []) do
    embedding =
      case AI.embed("#{subject_name} #{query}", meta) do
        {:ok, vector} ->
          vector

        {:error, reason} ->
          Logger.warning("Busca sem vetor semântico: #{inspect(reason)}")
          nil
      end

    {law_id, article} = cited_article(query)

    # Os termos são ligados por OU: perguntas longas raramente contêm todas as palavras.
    # `lexical` é a parte das palavras da pergunta que o trecho contém, com um pequeno
    # desempate pela frequência; assim fica entre 0 e 1, como a semelhança dos vetores.
    # Palavra rara no acervo ("interceptação") pesa mais que palavra comum ("pode").
    sql = """
    with q as (
      select nullif(replace(plainto_tsquery('portuguese', $1)::text, '&', '|'), '')::tsquery as terms,
        tsvector_to_array(to_tsvector('portuguese', $1)) as words
    ), weights as materialized (
      select term, ln((total.count + 1.0) / (0.5 + (
        select count(*) from knowledge_chunks k where k.is_active and k.fts_pt @@ term
      ))) as weight
      from q cross join unnest(q.words) as word
        cross join lateral (select quote_literal(word)::tsquery as term) as terms
        cross join (select count(*) from knowledge_chunks where is_active) as total
    ), matched as materialized (
      select k.id, k.source_reference, k.content_excerpt,
        case when k.fts_pt @@ q.terms then
          0.8 * (
            select sum(weight) filter (where k.fts_pt @@ term) / sum(weight)
            from weights
          ) + 0.2 * ts_rank_cd(k.fts_pt, q.terms, 32)
        else 0 end as lexical,
        1 - (k.embedding <=> $2::text::vector) as semantic,
        case when $3 <> '' and k.subject_tag ilike '%' || $3 || '%' then 0.2 else 0 end as subject,
        coalesce(k.law_id = $5 and k.content_excerpt ~ $6, false) as cited
      from knowledge_chunks k cross join q
      where k.is_active
    )
    select id, source_reference, content_excerpt from matched
    where cited or subject > 0 or case
      when $2::text is null then lexical > 0
      when semantic is null then lexical >= 0.5
      else semantic > #{@min_similarity} end
    order by cited desc, 0.45 * lexical + 0.55 * coalesce(semantic, 0.8 * lexical) + subject desc
    limit $4
    """

    %{rows: rows} = Repo.query!(sql, [query, embedding, subject_name, limit, law_id, article])

    Enum.map(rows, fn [id, reference, excerpt] ->
      %{
        id: Ecto.UUID.cast!(id),
        source_reference: reference,
        content_excerpt: Overruled.annotate(excerpt)
      }
    end)
  end

  defp cited_article(query) do
    case Laws.cited(query) do
      {law_id, numbers} ->
        {law_id, "(^|\\n)Art\\.? *(#{Enum.map_join(numbers, "|", &article_pattern/1)})(?![0-9])"}

      nil ->
        {nil, nil}
    end
  end

  # Acima de mil, as leis escrevem "Art. 1.024".
  defp article_pattern(number) when number >= 1000,
    do:
      "#{div(number, 1000)}\\.?#{number |> rem(1000) |> to_string() |> String.pad_leading(3, "0")}"

  defp article_pattern(number), do: to_string(number)

  @doc "Material de estudo vigente da área, para a biblioteca do aluno (sem o texto das leis)."
  def list_for_area(area) do
    from(k in "knowledge_chunks",
      where: k.is_active and is_nil(k.law_id),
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

  @doc """
  Possíveis trechos substituídos por uma norma nova, para o revisor escolher. O texto das
  leis fica de fora porque se atualiza sozinho pelo Planalto.
  """
  def candidates(terms) do
    query = Enum.join(terms, " ")

    from(k in "knowledge_chunks",
      where:
        k.is_active and is_nil(k.law_id) and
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
      case AI.embed("#{attrs.source_reference} #{attrs.content_excerpt}", purpose: "acervo") do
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
