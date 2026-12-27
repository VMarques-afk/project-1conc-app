defmodule OneConc.Exams.Contests do
  @moduledoc """
  Transforma cada concurso publicado em uma prova, com as disciplinas e os pesos do edital.
  Um concurso novo no catálogo aparece aqui sem mudar o código.
  """
  import Ecto.Query
  alias OneConc.Catalog
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.{Question, Trends}
  alias OneConc.Repo

  @prefix "concurso-"
  @question_count 20
  @minutes 40

  def question_count, do: @question_count

  @doc "Concursos abertos ou previstos, primeiro os da área do aluno."
  def list(area) do
    from(e in base(), where: e.status in ["aberto", "previsto"], order_by: e.organ)
    |> Repo.all()
    |> Enum.map(&slot/1)
    |> Enum.reject(&(&1.subjects == []))
    |> Enum.sort_by(&(&1.area != area))
  end

  def fetch(@prefix <> slug) do
    with row when is_map(row) <- Repo.one(from e in base(), where: e.slug == ^slug),
         %{subjects: [_ | _]} = slot <- slot(row) do
      {:ok, slot}
    else
      _none -> {:error, :not_found}
    end
  end

  def fetch(_slot_id), do: {:error, :not_found}

  defp base do
    from e in "catalog_exam_editais",
      where: e.status in ["aberto", "previsto", "historico"],
      select: %{
        slug: e.slug,
        title: e.title,
        organ: e.organ,
        board: e.board,
        status: e.status,
        track: e.category_track,
        blueprint: e.blueprint_json
      }
  end

  defp slot(row) do
    area = Catalog.area_of_track(row.track)
    board = board(row.board)
    format = row.blueprint["questionFormat"]

    %{
      id: @prefix <> row.slug,
      kind: "nao_oficial",
      title: "Prova — #{row.organ}",
      organ: row.organ,
      role: role(row.title, row.organ),
      status: row.status,
      area: area,
      board: board,
      question_format:
        if(format in Question.formats(), do: format, else: Blueprints.question_format(board)),
      question_count: @question_count,
      duration_minutes: @minutes,
      penalty_factor: 0.0,
      subjects: subjects(row.blueprint["subjects"], area)
    }
  end

  # Muitos títulos do catálogo já trazem o órgão: "Polícia Federal — Agente".
  defp role(title, organ),
    do:
      title
      |> String.replace_prefix("#{organ} — ", "")
      |> String.replace_suffix(" — #{organ}", "")

  # "FGV (OAB)" e "Cebraspe" viram os nomes usados no resto do sistema.
  defp board(name) do
    name = String.upcase(name)
    Enum.find(Blueprints.boards(), "FGV", &String.contains?(name, &1))
  end

  # Uma linha do edital pode juntar várias disciplinas; o peso é dividido entre elas.
  defp subjects(items, area) do
    items = for %{"name" => name} = item <- List.wrap(items), is_binary(name), do: item
    # Edital publicado sem nenhum peso: todas as linhas valem o mesmo.
    weighted? = Enum.any?(items, &positive?(&1["weightPercent"]))

    for item <- items,
        weight = if(weighted?, do: item["weightPercent"], else: 1),
        positive?(weight),
        matches = Blueprints.match_subjects(item["name"], area),
        subject <- matches do
      subject
      |> Map.put(:weight_percent, weight / length(matches))
      |> Map.put(:own_topics, own_topics(subject, item["syllabusTopics"], matches, area))
    end
    |> Enum.group_by(& &1.id)
    |> Enum.map(fn {_id, [subject | _] = same} ->
      topics = same |> Enum.flat_map(& &1.own_topics) |> Enum.uniq()

      subject
      |> Map.delete(:own_topics)
      |> Map.merge(%{
        weight_percent: same |> Enum.map(& &1.weight_percent) |> Enum.sum(),
        # Os tópicos do edital mandam; os do catálogo só valem quando ele não os detalha.
        syllabus_topics: if(topics == [], do: subject.syllabus_topics, else: topics)
      })
    end)
  end

  defp positive?(value), do: is_number(value) and value > 0

  # Em linha com várias disciplinas, cada tópico vai para a que ele cita ou, sem citação, para a
  # que tem um tópico parecido no catálogo; na dúvida, a primeira.
  defp own_topics(subject, topics, matches, area) do
    ids = Enum.map(matches, & &1.id)

    similar = fn topic ->
      Enum.find_value(matches, fn match ->
        if Trends.match_topic(%{topic_tag: topic, statement: ""}, match.syllabus_topics),
          do: match.id
      end)
    end

    for topic <- List.wrap(topics), is_binary(topic) and String.trim(topic) != "" do
      cited = for s <- Blueprints.match_subjects(topic, area), s.id in ids, do: s.id
      {String.trim(topic), List.first(cited) || similar.(topic) || hd(ids)}
    end
    |> Enum.filter(fn {_topic, id} -> id == subject.id end)
    |> Enum.map(&elem(&1, 0))
  end
end
