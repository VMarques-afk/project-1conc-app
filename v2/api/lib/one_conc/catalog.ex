defmodule OneConc.Catalog do
  @moduledoc "Editais, atualizações de lei e notícias já publicados."
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.{News, Repo}

  @tracks %{
    "direito" => ["tribunais_juridico", "administrativo_previdenciario"],
    "policial" => ["policial"],
    "ti" => ["certificacoes_ti", "fiscal_bancario"]
  }

  @status %{"aberto" => "Aberto", "previsto" => "Previsto", "historico" => "Histórico"}

  @news_sections %{"governo" => "Legislação", "concursos" => "Editais & Bancas"}
  @no_photo %{source: nil, paragraphs: [], image_url: nil, image_credit: nil}

  @law_patterns %{
    "direito" =>
      ~r/direito|constitui|processo|administrativ|penal|civil|tribut|stf|stj|oab|código/iu,
    "policial" =>
      ~r/penal|polícia|policial|segurança|crime|trânsito|ctb|constitui|administrativ/iu,
    "ti" => ~r/tecnologia|digital|dados|lgpd|ciber|internet|inteligência artificial|software/iu
  }

  def area_of_track(track),
    do: Enum.find_value(@tracks, "direito", fn {area, tracks} -> if track in tracks, do: area end)

  def tracks, do: @tracks |> Map.values() |> List.flatten()

  def editais(area) do
    from(e in "catalog_exam_editais",
      where: e.category_track in ^@tracks[area] and e.status in ^Map.keys(@status),
      order_by: [desc: e.exam_year, desc: e.discovered_at],
      limit: 200,
      select: %{
        id: type(e.id, :binary_id),
        slug: e.slug,
        title: e.title,
        organ: e.organ,
        board: e.board,
        exam_year: e.exam_year,
        status: e.status,
        category_track: e.category_track,
        source_url: e.source_url,
        requirements_summary: e.requirements_summary,
        blueprint: e.blueprint_json,
        discovered_at: type(e.discovered_at, :utc_datetime_usec)
      }
    )
    |> Repo.all()
    |> Enum.map(fn edital ->
      {blueprint, edital} = Map.pop(edital, :blueprint)
      names = for %{"name" => name} <- List.wrap(blueprint["subjects"]), is_binary(name), do: name
      Map.merge(edital, %{status: @status[edital.status], key_subjects: Enum.take(names, 6)})
    end)
  end

  @doc """
  Tudo o que o jornal mostra, do mais novo para o mais antigo. `kind` diz de onde veio:
  lei revisada, notícia de agência pública ou edital do catálogo (a data dele é a do cadastro).
  """
  def journal(area) do
    laws =
      from(a in "legislative_daily_alerts",
        order_by: [desc: a.published_at_ms],
        limit: 100,
        select: %{
          id: type(a.id, :binary_id),
          norm_identifier: a.norm_identifier,
          title: a.norm_title,
          summary: a.change_summary_ptbr,
          previous_rule: a.previous_rule_summary,
          new_rule: a.new_rule_summary,
          official_url: a.official_url,
          published_at_ms: a.published_at_ms,
          tags: a.affected_subject_tags,
          topics: a.affected_topics
        }
      )
      |> Repo.all()
      |> Enum.filter(&affects?(&1, area))
      |> Enum.take(30)
      |> Enum.map(fn law ->
        law
        |> Map.delete(:topics)
        |> Map.merge(%{kind: "lei", section: "Legislação"})
        |> Map.merge(@no_photo)
      end)

    editais =
      area
      |> editais()
      |> Enum.take(6)
      |> Enum.map(fn e ->
        %{
          id: "edital-#{e.id}",
          kind: "edital",
          norm_identifier: e.slug,
          title: "#{e.organ} (#{e.exam_year}) — #{e.status}",
          section: "Editais & Bancas",
          summary:
            e.requirements_summary || "Edital cadastrado para #{e.organ} com banca #{e.board}.",
          previous_rule: nil,
          new_rule: "Banca: #{e.board} • Situação: #{e.status}",
          official_url: e.source_url,
          published_at_ms: DateTime.to_unix(e.discovered_at, :millisecond),
          tags: Enum.take(e.key_subjects, 3)
        }
        |> Map.merge(@no_photo)
      end)

    (laws ++ editais ++ news(area))
    |> Enum.sort_by(& &1.published_at_ms, :desc)
    |> News.prioritize()
  end

  defp news(area) do
    for item <- News.list(area) do
      {published_at, item} = Map.pop!(item, :published_at)

      Map.merge(item, %{
        kind: "noticia",
        section: @news_sections[item.section],
        norm_identifier: item.source,
        previous_rule: nil,
        new_rule: nil,
        published_at_ms: DateTime.to_unix(published_at, :millisecond),
        tags: []
      })
    end
  end

  defp affects?(law, area) do
    Enum.any?(law.tags, &match?({^area, _}, Blueprints.classify(&1, area))) or
      Enum.join([law.title, law.summary | law.tags ++ law.topics], " ") =~ @law_patterns[area]
  end
end
