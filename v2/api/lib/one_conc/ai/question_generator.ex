defmodule OneConc.AI.QuestionGenerator do
  @moduledoc """
  Elabora questões e só aceita as que passam por duas barreiras:

    1. estrutura válida (formato, alternativas distintas e gabarito existente);
    2. conferência cega: a IA resolve a questão sem ver o gabarito e precisa chegar à
       mesma resposta, sem apontar ambiguidade.

  Isso reduz erros, mas não substitui revisão humana. Por isso a questão entra como
  `verificada_auto`, e só um administrador a torna `aprovada`.
  """
  require Logger
  alias OneConc.AI
  alias OneConc.Content.Knowledge
  alias OneConc.Exams.Question
  alias OneConc.Repo

  @batch 6

  @directives %{
    "rebuild_foundations" =>
      "Reconstrua a base: cobre conceitos fundamentais, com enunciados diretos.",
    "reinforce_distractors" =>
      "Use alternativas próximas entre si, que exijam distinguir conceitos vizinhos.",
    "train_literal_traps" =>
      "Explore palavras decisivas, exceções e prazos que punem a leitura apressada.",
    "spaced_memory_refresh" => "Reative o conteúdo já estudado com uma abordagem nova.",
    "explore_initial_baseline" => "Varie os tópicos para medir o nível real do aluno.",
    "advance_complexity" => "Aumente a complexidade com casos práticos e combinação de regras."
  }

  @doc "Gera até `target.count` questões e devolve as que foram gravadas."
  def generate(target, attempt) do
    count = min(target.count, @batch)
    subject = OneConc.Catalog.Blueprints.subject(attempt.area, target.subject_id)
    topics = if target.topic, do: [target.topic], else: subject.syllabus_topics
    sources = Knowledge.search(subject.name, Enum.join(topics, " "), 5)

    with {:ok, %{"questions" => raw}, model} when is_list(raw) <-
           AI.json([%{text: prompt(target, subject, topics, sources, attempt, count)}],
             temperature: 0.6,
             timeout: 60_000
           ) do
      drafts =
        raw
        |> Enum.take(count)
        |> Enum.map(&build(&1, target, subject, topics, sources, attempt, model))
        |> Enum.filter(& &1.valid?)

      with {:ok, approved} <- verify(drafts), do: {:ok, insert_new(approved)}
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  defp build(raw, target, subject, topics, sources, attempt, model) when is_map(raw) do
    topic = if raw["topic"] in topics, do: raw["topic"], else: hd(topics)
    {options, correct} = arrange(attempt.question_format, raw["options"], raw["correctOptionId"])

    used =
      for index <- List.wrap(raw["sources"]),
          is_integer(index),
          index > 0,
          s = Enum.at(sources, index - 1),
          do: s.source_reference

    Question.changeset(%{
      board: attempt.board,
      organ: "Elaborada por IA",
      exam_year: Date.utc_today().year,
      subject_tag: subject.name,
      topic_tag: topic,
      question_format: attempt.question_format,
      statement: raw["statement"],
      options: options,
      correct_option_ids: List.wrap(correct),
      official_commentary: raw["commentary"],
      origin: "ia",
      review_status: "verificada_auto",
      area: attempt.area,
      subject_id: subject.id,
      difficulty_b: target.difficulty_b,
      source_references: Enum.uniq(used),
      source_model: model
    })
  end

  defp build(_raw, _target, _subject, _topics, _sources, _attempt, _model),
    do: Question.changeset(%{})

  defp arrange("true_false_penalty", _options, correct),
    do: {[%{"id" => "C", "text" => "Certo"}, %{"id" => "E", "text" => "Errado"}], correct}

  # Embaralha as alternativas: a IA tende a repetir a letra do gabarito.
  defp arrange(_format, options, correct) when is_list(options) do
    letters = ~w(A B C D E)
    shuffled = options |> Enum.filter(&is_map/1) |> Enum.shuffle()
    position = Enum.find_index(shuffled, &(&1["id"] == correct))

    {shuffled
     |> Enum.zip(letters)
     |> Enum.map(fn {option, id} -> %{"id" => id, "text" => option["text"]} end),
     position && Enum.at(letters, position)}
  end

  defp arrange(_format, _options, correct), do: {[], correct}

  defp verify([]), do: {:ok, []}

  defp verify(drafts) do
    questions = Enum.map(drafts, &Ecto.Changeset.apply_changes/1)
    models = Application.fetch_env!(:one_conc, :ai_verifier_models)

    with {:ok, %{"answers" => answers}, _model} when is_list(answers) <-
           AI.json([%{text: verification_prompt(questions)}],
             temperature: 0.0,
             timeout: 60_000,
             models: models
           ) do
      by_number = for %{"number" => n} = answer <- answers, into: %{}, do: {n, answer}

      approved =
        drafts
        |> Enum.with_index(1)
        |> Enum.filter(fn {draft, number} ->
          answer = Map.get(by_number, number, %{})
          correct = Ecto.Changeset.get_field(draft, :correct_option_ids)
          [answer["answer"]] == correct and answer["ambiguous"] == false
        end)
        |> Enum.map(&elem(&1, 0))

      if length(approved) < length(drafts),
        do:
          Logger.info(
            "Conferência descartou #{length(drafts) - length(approved)} de #{length(drafts)} questões"
          )

      {:ok, approved}
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  defp insert_new(changesets) do
    Enum.flat_map(changesets, fn changeset ->
      case Repo.insert(changeset) do
        {:ok, question} -> [question]
        {:error, _duplicate} -> []
      end
    end)
  end

  defp prompt(target, subject, topics, sources, attempt, count) do
    """
    Você elabora provas de concurso público no Brasil, no estilo da banca #{attempt.board}.
    Elabore exatamente #{count} questões inéditas de "#{subject.name}".
    Tópicos permitidos (copie o nome exato em "topic"): #{Enum.join(topics, "; ")}.
    Dificuldade: #{OneConc.Engine.Irt.level(target.difficulty_b)}. #{Map.fetch!(@directives, target.directive)}

    #{format_rules(attempt.question_format)}

    Regras:
    - Uma única resposta correta, sem ambiguidade e conforme a legislação vigente.
    - Não invente lei, súmula, artigo ou decisão. Na dúvida, cobre outro ponto.
    - Em "commentary", justifique o gabarito e explique a pegadinha.
    - Em "sources", informe os números das fontes abaixo que você usou (lista vazia se nenhuma).

    FONTES:
    #{sources |> Enum.with_index(1) |> Enum.map_join("\n", fn {s, i} -> "[#{i}] #{s.source_reference}: #{s.content_excerpt}" end)}
    """
  end

  defp format_rules("true_false_penalty") do
    """
    Formato: item de julgamento Certo ou Errado, com equilíbrio entre os dois.
    Responda só com este JSON:
    {"questions":[{"topic":"...","statement":"afirmação a julgar","correctOptionId":"C","commentary":"...","sources":[1]}]}
    """
  end

  defp format_rules(_multiple_choice) do
    """
    Formato: múltipla escolha com 5 alternativas.
    Responda só com este JSON:
    {"questions":[{"topic":"...","statement":"...","options":[{"id":"A","text":"..."},{"id":"B","text":"..."},{"id":"C","text":"..."},{"id":"D","text":"..."},{"id":"E","text":"..."}],"correctOptionId":"B","commentary":"...","sources":[1]}]}
    """
  end

  defp verification_prompt(questions) do
    items =
      questions
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {question, number} ->
        "QUESTÃO #{number}: #{question.statement}\n" <>
          Enum.map_join(question.options, "\n", &"#{&1["id"]}) #{&1["text"]}")
      end)

    """
    Resolva cada questão de concurso abaixo de forma independente e rigorosa.
    Marque "ambiguous": true se houver mais de uma resposta defensável, nenhuma correta,
    ou se o enunciado citar norma que não existe ou não está vigente.
    Responda só com este JSON: {"answers":[{"number":1,"answer":"B","ambiguous":false}]}

    #{items}
    """
  end
end
