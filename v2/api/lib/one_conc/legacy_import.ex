defmodule OneConc.LegacyImport do
  @moduledoc """
  Copia questões, acervo, editais e alertas do projeto Supabase atual para o novo.

  Só faz leituras na origem, pela API pública (`LEGACY_SUPABASE_URL` e
  `LEGACY_SUPABASE_KEY`, a chave publicável). Pode ser repetida sem duplicar dados.
  Questões marcadas como geradas por IA entram como `pendente`, porque a versão atual as
  gravou sem conferência.
  """
  alias OneConc.Catalog.Blueprints
  alias OneConc.Content.Knowledge
  alias OneConc.Exams.Question
  alias OneConc.{HTTP, Repo}

  @page 500

  def run do
    url = System.fetch_env!("LEGACY_SUPABASE_URL") |> String.trim_trailing("/")
    run(url, System.fetch_env!("LEGACY_SUPABASE_KEY"))
  end

  def run(url, key) do
    source = {url, key}

    %{
      questoes: import_questions(source),
      acervo: import_chunks(source),
      editais:
        import_rows(
          source,
          "catalog_exam_editais",
          ~w(slug title organ board exam_year status source_url content_hash requirements_summary blueprint_json category_track)
        ),
      alertas:
        import_rows(
          source,
          "legislative_daily_alerts",
          ~w(norm_identifier norm_title official_url affected_subject_tags affected_topics affected_keywords change_summary_ptbr previous_rule_summary new_rule_summary published_at_ms)
        )
    }
  end

  defp import_questions(source) do
    source
    |> rows("past_real_exam_items")
    |> Enum.map(fn row ->
      tags = List.wrap(row["style_tags"])
      ai? = "ia_validada" in tags or String.contains?(to_string(row["organ"]), "IA")
      {area, subject_id} = Blueprints.classify("#{row["subject_tag"]}") || {nil, nil}

      changeset =
        row
        |> Map.take(
          ~w(board organ exam_year subject_tag topic_tag question_format statement options correct_option_ids official_commentary)
        )
        |> Map.merge(%{
          "options" => normalize_options(row),
          "correct_option_ids" => normalize_answer(row),
          "style_tags" => tags,
          "origin" => if(ai?, do: "ia", else: "prova_real"),
          "review_status" => if(ai? or is_nil(area), do: "pendente", else: "aprovada"),
          "area" => area,
          "subject_id" => subject_id
        })
        |> Question.changeset()

      case Repo.insert(changeset) do
        {:ok, _question} -> :importadas
        {:error, %{errors: [content_hash: _]}} -> :ja_existiam
        {:error, _invalid} -> :invalidas
      end
    end)
    |> Enum.frequencies()
  end

  # O projeto atual usa letras e grafias variadas para Certo/Errado.
  defp normalize_options(%{"question_format" => "true_false_penalty"}),
    do: [%{"id" => "C", "text" => "Certo"}, %{"id" => "E", "text" => "Errado"}]

  defp normalize_options(row) do
    for option <- List.wrap(row["options"]),
        is_map(option),
        do: %{"id" => to_string(option["id"]), "text" => to_string(option["text"])}
  end

  defp normalize_answer(%{"question_format" => "true_false_penalty"} = row) do
    for id <- List.wrap(row["correct_option_ids"]) do
      option = Enum.find(List.wrap(row["options"]), &(is_map(&1) and &1["id"] == id))
      text = String.downcase(to_string((option && option["text"]) || id))

      cond do
        text in ["c", "certo", "verdadeiro"] or String.starts_with?(text, "certo") -> "C"
        text in ["e", "errado", "falso"] or String.starts_with?(text, "errado") -> "E"
        true -> "?"
      end
    end
  end

  defp normalize_answer(row), do: Enum.map(List.wrap(row["correct_option_ids"]), &to_string/1)

  defp import_chunks(source) do
    source
    |> rows("knowledge_chunks", "&is_active=eq.true")
    |> Enum.map(fn row ->
      exists? =
        Repo.query!(
          "select 1 from knowledge_chunks where source_reference = $1 and content_excerpt = $2",
          [row["source_reference"], row["content_excerpt"]]
        ).num_rows > 0

      if exists? do
        :ja_existiam
      else
        Knowledge.insert!(%{
          subject_tag: row["subject_tag"],
          topic_tag: row["topic_tag"],
          source_reference: row["source_reference"],
          content_excerpt: row["content_excerpt"],
          keywords: List.wrap(row["keywords"]),
          norm_code: row["norm_code"]
        })

        :importadas
      end
    end)
    |> Enum.frequencies()
  end

  defp import_rows(source, table, columns) do
    entries = for row <- rows(source, table), do: Map.new(columns, &{String.to_atom(&1), row[&1]})
    {count, _} = Repo.insert_all(table, entries, on_conflict: :nothing)
    %{importadas: count, ja_existiam: length(entries) - count}
  end

  defp rows(source, table, filter \\ "", offset \\ 0) do
    {url, key} = source

    request =
      HTTP.new(
        url: "#{url}/rest/v1/#{table}?select=*#{filter}&order=id&limit=#{@page}&offset=#{offset}",
        headers: [{"apikey", key}]
      )

    case Req.get!(request) do
      %{status: 200, body: page} when length(page) == @page ->
        page ++ rows(source, table, filter, offset + @page)

      %{status: 200, body: page} ->
        page

      %{status: status} ->
        raise "O projeto atual recusou a leitura de #{table} (HTTP #{status})."
    end
  end
end
