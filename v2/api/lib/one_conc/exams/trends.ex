defmodule OneConc.Exams.Trends do
  @moduledoc """
  O que tende a cair: combina o peso do edital com a frequência de cada tópico nas provas
  antigas aprovadas. Prova do mesmo órgão vale mais que a da mesma banca, que vale mais que a
  das outras; prova recente vale mais que antiga.

  É uma tendência estatística, não uma previsão garantida. Por isso o resultado sempre traz o
  tamanho da amostra e a confiança.
  """
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.Question
  alias OneConc.Repo
  alias OneConc.Students

  @same_organ 3.0
  @same_board 1.0
  @other_board 0.3
  @yearly_decay 0.85
  @min_match 0.34

  @doc """
  Recebe `board`, `organ` (ou `nil`) e `subjects` com pesos e tópicos. Cada tópico volta com
  `share`, a parte esperada da prova em %, e `seen`, as questões reais em que apareceu.
  """
  def forecast(%{board: board, subjects: subjects} = contest) do
    organ = Map.get(contest, :organ)
    year = Students.today().year
    questions = questions()
    total_weight = subjects |> Enum.map(& &1.weight_percent) |> Enum.sum()

    topics =
      Enum.flat_map(subjects, fn subject ->
        hits =
          for question <- questions,
              subject.id in question.subject_ids,
              topic = match_topic(question, subject.syllabus_topics),
              do: {topic, weight(question, board, organ, year)}

        weights = Enum.reduce(hits, %{}, fn {t, w}, acc -> Map.update(acc, t, w, &(&1 + w)) end)
        seen = Enum.frequencies_by(hits, &elem(&1, 0))
        # Somar 1 a cada tópico impede que poucas questões zerem o resto do edital.
        base = Enum.sum(Map.values(weights)) + length(subject.syllabus_topics)

        for topic <- subject.syllabus_topics do
          share = (Map.get(weights, topic, 0.0) + 1) / base

          %{
            subject_id: subject.id,
            subject_name: subject.name,
            topic: topic,
            share: Float.round(subject.weight_percent / total_weight * share * 100, 1),
            seen: Map.get(seen, topic, 0)
          }
        end
      end)

    ids = MapSet.new(subjects, & &1.id)
    relevant = Enum.filter(questions, fn q -> Enum.any?(q.subject_ids, &(&1 in ids)) end)
    of_board = Enum.count(relevant, &same_board?(&1, board))

    %{
      topics: Enum.sort_by(topics, &{-&1.share, &1.topic}),
      sample: %{
        total: length(relevant),
        board: of_board,
        organ: Enum.count(relevant, &same_organ?(&1, organ))
      },
      confidence: confidence(of_board)
    }
  end

  defp confidence(count) when count >= 300, do: "alta"
  defp confidence(count) when count >= 80, do: "media"
  defp confidence(_count), do: "baixa"

  defp questions do
    from(q in Question,
      where: q.origin == "prova_real" and q.review_status == "aprovada",
      order_by: [desc: q.exam_year],
      limit: 10_000,
      select: map(q, ~w(board organ exam_year subject_id subject_tag topic_tag statement)a)
    )
    |> Repo.all()
    |> Enum.map(fn question ->
      # A mesma disciplina tem identificadores diferentes em cada área.
      ids = question.subject_tag |> Blueprints.subjects_matching() |> Enum.map(& &1.id)
      Map.put(question, :subject_ids, Enum.uniq([question.subject_id | ids]))
    end)
  end

  defp weight(question, board, organ, year) do
    base =
      cond do
        same_organ?(question, organ) -> @same_organ
        same_board?(question, board) -> @same_board
        true -> @other_board
      end

    base * :math.pow(@yearly_decay, max(0, year - question.exam_year))
  end

  defp same_board?(question, board), do: String.contains?(String.upcase(question.board), board)
  defp same_organ?(_question, nil), do: false
  defp same_organ?(question, organ), do: String.downcase(question.organ) == String.downcase(organ)

  # Cada edital escreve o tópico de um jeito: sem nome igual, vale o mais parecido.
  @doc false
  def match_topic(question, topics) do
    if question.topic_tag in topics do
      question.topic_tag
    else
      text = MapSet.new(stems("#{question.topic_tag} #{question.statement}"))

      topics
      |> Enum.map(fn topic ->
        stems = stems(topic)
        {topic, Enum.count(stems, &(&1 in text)) / max(1, length(stems))}
      end)
      |> Enum.max_by(&elem(&1, 1), fn -> {nil, 0} end)
      |> case do
        {topic, score} when score >= @min_match -> topic
        _weak -> nil
      end
    end
  end

  defp stems(text) do
    text
    |> String.downcase()
    |> String.split(~r/[^\p{L}\d]+/u, trim: true)
    |> Enum.filter(&(String.length(&1) >= 4))
    |> Enum.map(&String.slice(&1, 0, 6))
    |> Enum.uniq()
  end
end
