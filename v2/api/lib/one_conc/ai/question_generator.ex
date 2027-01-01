defmodule OneConc.AI.QuestionGenerator do
  @moduledoc """
  Elabora questões e só aceita as que passam pelas barreiras:

    1. estrutura válida (formato, alternativas distintas e gabarito existente);
    2. nas provas de concurso, as regras do agente exclusivo (`OneConc.Agents.Rules`);
    3. conferência cega: a IA resolve a questão sem ver o gabarito e precisa chegar à
       mesma resposta, sem apontar ambiguidade.

  Isso reduz erros, mas não substitui revisão humana. Por isso a questão entra como
  `verificada_auto`, e só um administrador a torna `aprovada`.
  """
  import Ecto.Query, only: [dynamic: 2, from: 2]
  require Logger
  alias OneConc.Agents.{Manager, Rules}
  alias OneConc.AI
  alias OneConc.Confirmation
  alias OneConc.Confirmation.Commentary
  alias OneConc.Content.{Knowledge, Overruled}
  alias OneConc.Exams.Question
  alias OneConc.Repo

  @batch 10
  @question_fields %{
    statement: :string,
    options: {:list, %{id: :string, text: :string}},
    correctOptionId: :string,
    commentary: :string,
    sources: {:list, :integer}
  }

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

  @doc """
  Gera até `target.count` questões e devolve as que foram gravadas. O contexto traz `board`,
  `question_format`, `purpose` e, nas provas de concurso, o `agent` que assina as questões.
  """
  def generate(target, attempt) do
    agent = attempt[:agent]
    meta = [purpose: attempt[:purpose] || "questoes", agent_id: agent && agent.id]
    count = min(target.count, @batch)
    subject = OneConc.Catalog.Blueprints.subject(target.subject_id)

    topics =
      if target.topic,
        do: [target.topic],
        else: (agent && Rules.topics(agent.rules, subject.id)) || subject.syllabus_topics

    sources = Knowledge.search(subject.name, Enum.join(topics, " "), 5, meta)

    with {:ok, %{"questions" => raw}, model} when is_list(raw) <-
           AI.json([%{text: prompt(target, subject, topics, sources, attempt, count)}],
             temperature: 0.6,
             # A lista fechada impede que um nome quase igual descarte o lote inteiro.
             schema:
               AI.list_schema(:questions, Map.put(@question_fields, :topic, {:enum, topics})),
             timeout: 50_000,
             purpose: meta[:purpose],
             agent_id: meta[:agent_id],
             models: Application.fetch_env!(:one_conc, :ai_question_models)
           ) do
      {drafts, invalid} =
        raw
        |> Enum.take(count)
        |> Enum.map(&build(&1, target, subject, topics, sources, attempt, model))
        |> Enum.split_with(& &1.valid?)

      if invalid != [],
        do:
          Logger.info(
            "Estrutura inválida em #{length(invalid)} de #{length(raw)} questões: " <>
              inspect(invalid |> Enum.flat_map(& &1.errors) |> Enum.uniq())
          )

      obedient = drafts |> Enum.reject(&overruled?/1) |> follow_rules(agent, subject.id)

      with {:ok, approved} <- verify(obedient, model, meta) do
        if agent, do: Manager.record_run(agent.id, subject.id, length(raw), length(approved))
        {:ok, insert_new(approved)}
      end
    else
      {:ok, unexpected, model} ->
        Logger.warning(
          "Formato inesperado de #{model}: #{inspect(unexpected, printable_limit: 120, limit: 3)}"
        )

        {:error, :invalid_ai_response}

      error ->
        error
    end
  end

  defp overruled?(draft) do
    question = Ecto.Changeset.apply_changes(draft)
    options = Enum.map(question.options, & &1["text"])

    [question.statement, question.official_commentary | options]
    |> Enum.join("\n")
    |> Overruled.violation() != nil
  end

  defp follow_rules(drafts, nil, _subject_id), do: drafts

  defp follow_rules(drafts, agent, subject_id) do
    existing = existing_statements(agent, subject_id)

    {kept, _statements} =
      Enum.reduce(drafts, {[], existing}, fn draft, {kept, statements} ->
        question = Ecto.Changeset.apply_changes(draft)

        case Rules.violations(question, agent.rules, statements) do
          [] ->
            {[draft | kept], [question.statement | statements]}

          reasons ->
            Logger.info("#{agent.name} descartou uma questão: #{Enum.join(reasons, ", ")}")
            {kept, statements}
        end
      end)

    Enum.reverse(kept)
  end

  defp existing_statements(agent, subject_id) do
    Repo.all(
      from q in Question,
        where:
          q.subject_id == ^subject_id and (q.agent_id == ^agent.id or q.origin == "prova_real"),
        order_by: [desc: q.created_at],
        limit: 400,
        select: q.statement
    )
  end

  defp build(raw, target, subject, topics, sources, attempt, model) when is_map(raw) do
    # Para um agente, tópico fora do edital é motivo de descarte, não de correção.
    topic = if raw["topic"] in topics or attempt[:agent], do: raw["topic"], else: hd(topics)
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
      official_commentary: commentary(raw, attempt.question_format, correct),
      origin: "ia",
      review_status: "verificada_auto",
      area: subject.area,
      subject_id: subject.id,
      difficulty_b: target.difficulty_b,
      source_references: Enum.uniq(used),
      source_model: model,
      agent_id: attempt[:agent] && attempt[:agent].id
    })
  end

  defp build(_raw, _target, _subject, _topics, _sources, _attempt, _model),
    do: Question.changeset(%{})

  # As opções acabaram de mudar de letra; o comentário precisa acompanhar.
  defp commentary(%{"commentary" => text} = raw, format, correct)
       when is_binary(text) and is_binary(correct) and format != "true_false_penalty",
       do: Commentary.relabel(text, correct, raw["correctOptionId"])

  defp commentary(raw, _format, _correct), do: raw["commentary"]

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

  defp verify([], _writer, _meta), do: {:ok, []}

  defp verify(drafts, writer, meta) do
    questions = Enum.map(drafts, &Ecto.Changeset.apply_changes/1)

    with {:ok, %{"answers" => answers}, _model} when is_list(answers) <-
           AI.json([%{text: verification_prompt(questions)}],
             temperature: 0.0,
             schema:
               AI.list_schema(:answers, %{number: :integer, answer: :string, ambiguous: :boolean}),
             # Com raciocínio alto, a resposta às vezes passa de um minuto. Só quem tem um aluno
             # esperando desiste antes.
             timeout: if(meta[:purpose] == "questoes", do: 120_000, else: 50_000),
             # Sem raciocínio alto, a conferência erra cerca de 1 em cada 9 questões.
             thinking: "high",
             purpose: meta[:purpose],
             agent_id: meta[:agent_id],
             # Sem um aluno esperando, vale aguardar o conferente ficar livre.
             patience: if(meta[:purpose] == "questoes", do: 2, else: 0),
             models: AI.verifiers(writer)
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
    #{if attempt[:agent], do: Rules.prompt(attempt[:agent].rules, subject.id)}

    Regras:
    - Uma única resposta correta, sem ambiguidade e conforme a legislação vigente.
    - Não invente lei, súmula, artigo ou decisão. Na dúvida, cobre outro ponto.
    - Em "commentary", justifique o gabarito e explique a pegadinha. Nunca cite a letra de uma
      alternativa, porque a ordem muda: diga o que ela afirma.
    - Baseie-se nas fontes abaixo sempre que elas tratarem do tópico.
    - Em "sources", informe os números das fontes que você usou (lista vazia se nenhuma).
    #{avoid(subject, topics, attempt)}
    #{lessons(subject)}

    FONTES:
    #{sources |> Enum.with_index(1) |> Enum.map_join("\n", fn {s, i} -> "[#{i}] #{s.source_reference}: #{s.content_excerpt}" end)}
    """
  end

  defp lessons(subject) do
    case Confirmation.lessons(subject.id) do
      [] ->
        ""

      errors ->
        "- O motor de confirmação bloqueou questões desta matéria por erros assim. Não os repita:\n" <>
          Enum.map_join(errors, "\n", &"  * #{&1}")
    end
  end

  # Sem isto, lotes seguidos do mesmo tópico repetem as mesmas ideias.
  defp avoid(subject, topics, attempt) do
    owner =
      if attempt[:agent],
        do: dynamic([q], q.agent_id == ^attempt[:agent].id),
        else: dynamic([q], is_nil(q.agent_id))

    statements =
      Repo.all(
        from q in Question,
          where: ^owner,
          where:
            q.subject_id == ^subject.id and q.topic_tag in ^topics and
              q.question_format == ^attempt.question_format,
          order_by: [desc: q.created_at],
          limit: 15,
          select: q.statement
      )

    if statements != [],
      do:
        "- Não repita a ideia destas questões que já existem:\n" <>
          Enum.map_join(statements, "\n", &"  * #{String.slice(&1, 0, 180)}")
  end

  defp format_rules("true_false_penalty") do
    """
    Formato: item de julgamento Certo ou Errado, com equilíbrio entre os dois ("options" vazia).
    Responda só com este JSON:
    {"questions":[{"topic":"...","statement":"afirmação a julgar","correctOptionId":"C","commentary":"...","sources":[1]}]}
    """
  end

  defp format_rules("multiple_choice_4") do
    """
    Formato: múltipla escolha com 4 alternativas.
    Responda só com este JSON:
    {"questions":[{"topic":"...","statement":"...","options":[{"id":"A","text":"..."},{"id":"B","text":"..."},{"id":"C","text":"..."},{"id":"D","text":"..."}],"correctOptionId":"B","commentary":"...","sources":[1]}]}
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
    ou se o enunciado citar norma que não existe, não está vigente ou que o STF já derrubou.
    Responda só com este JSON: {"answers":[{"number":1,"answer":"B","ambiguous":false}]}

    #{items}
    """
  end
end
