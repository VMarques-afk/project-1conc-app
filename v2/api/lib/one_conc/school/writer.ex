defmodule OneConc.School.Writer do
  @moduledoc """
  Escreve uma aula a partir do acervo e só a grava se um segundo modelo, sem ver o gabarito,
  concordar com as explicações e resolver as tarefas com a mesma resposta.
  """
  import Ecto.Query
  require Logger
  alias OneConc.AI
  alias OneConc.Content.Knowledge
  alias OneConc.Repo
  alias OneConc.School.Lesson

  @formats %{
    "rapida" => %{
      blocks: 3,
      challenge: 3,
      sources: 4,
      words: "50 a 80",
      tone: "Vá direto ao que mais cai em prova: regra, exceção e pegadinha. Nada de introdução."
    },
    "completa" => %{
      blocks: 5,
      challenge: 4,
      sources: 6,
      words: "90 a 140",
      tone: "Explique o porquê de cada regra e mostre como ela aparece em prova."
    },
    "detalhada" => %{
      blocks: 7,
      challenge: 6,
      sources: 8,
      words: "140 a 210",
      tone:
        "Ensine desde o zero, como em uma escola: comece pela ideia mais simples, defina cada " <>
          "termo novo, faça comparações do dia a dia e avance aos poucos até o nível da prova."
    }
  }

  # Menos que isto e a aula fica sem prática suficiente.
  @min_kept 0.6
  @min_challenge 2

  @doc "Uma aula reprovada na conferência é reescrita do zero uma vez."
  def write(subject, topic, depth, purpose) do
    with {:error, :lesson_rejected} <- attempt(subject, topic, depth, purpose),
         do: attempt(subject, topic, depth, purpose)
  end

  defp attempt(subject, topic, depth, purpose) do
    format = Map.fetch!(@formats, depth)
    sources = Knowledge.search(subject.name, topic, format.sources, purpose: purpose)

    with {:ok, raw, model} <-
           AI.json([%{text: prompt(subject, topic, format, sources)}],
             temperature: 0.5,
             schema: schema(),
             timeout: 100_000,
             purpose: purpose,
             models: Application.fetch_env!(:one_conc, :ai_question_models)
           ),
         {:ok, title, content} <- parse(raw, format),
         :ok <- check_spelling(title, content),
         {:ok, content} <- verify(content, purpose) do
      used =
        for index <- List.wrap(raw["sources"]),
            is_integer(index) and index > 0,
            source = Enum.at(sources, index - 1),
            do: source

      save(%Lesson{
        subject_id: subject.id,
        topic: topic,
        depth: depth,
        title: title,
        content: content,
        source_references: used |> Enum.map(& &1.source_reference) |> Enum.uniq(),
        chunk_ids: used |> Enum.map(& &1.id) |> Enum.uniq(),
        source_model: model
      })
    end
  end

  defp save(lesson) do
    Repo.transaction(fn ->
      # Só chega aqui sem versão válida: a que existir usa trecho que deixou de valer.
      Repo.update_all(
        from(l in Lesson,
          where:
            l.subject_id == ^lesson.subject_id and l.topic == ^lesson.topic and
              l.depth == ^lesson.depth and l.is_active
        ),
        set: [is_active: false]
      )

      Repo.insert!(lesson)
    end)
  end

  defp parse(
         %{"title" => title, "goal" => goal, "blocks" => blocks, "challenge" => challenge} = raw,
         format
       )
       when is_binary(title) and is_binary(goal) and is_list(blocks) and is_list(challenge) do
    blocks =
      for %{"title" => heading, "explanation" => text} = block <- blocks,
          is_binary(heading) and is_binary(text) and String.length(text) >= 80 do
        %{
          "title" => String.trim(heading),
          "explanation" => String.trim(text),
          "example" => block["example"] |> to_string() |> String.trim(),
          "task" => Lesson.build_task(block["task"])
        }
      end

    challenge = challenge |> Enum.map(&Lesson.build_task/1) |> Enum.reject(&is_nil/1)
    summary = for item <- List.wrap(raw["summary"]), is_binary(item), do: String.trim(item)

    if length(blocks) >= format.blocks - 1 and length(challenge) >= @min_challenge do
      {:ok, String.slice(title, 0, 200),
       %{
         "goal" => goal,
         "blocks" => blocks,
         "challenge" => challenge,
         "summary" => Enum.take(summary, 8)
       }}
    else
      {:error, :invalid_ai_response}
    end
  end

  defp parse(_raw, _format), do: {:error, :invalid_ai_response}

  # Os modelos às vezes escrevem uma aula inteira sem acentos ("nao", "investigacao").
  @unaccented ~r/(?<!\p{L})(nao|sao|tambem|voce|\p{L}+(cao|coes))(?!\p{L})/iu

  defp check_spelling(title, content) do
    text = Enum.join([title, Jason.encode!(content)], " ")

    if length(Regex.scan(@unaccented, text)) > 2 do
      Logger.info("Aula descartada: texto sem acentos")
      {:error, :lesson_rejected}
    else
      :ok
    end
  end

  # --- Conferência --------------------------------------------------------------------------

  defp verify(content, purpose) do
    lesson = %Lesson{content: content}
    tasks = Lesson.block_tasks(lesson) ++ Lesson.challenge_tasks(lesson)

    schema =
      AI.schema(%{
        tasks: {:list, %{id: :string, answer: {:list, :integer}, ambiguous: :boolean}},
        wrongBlocks: {:list, :integer}
      })

    with {:ok, %{"tasks" => answers, "wrongBlocks" => wrong}, _model}
         when is_list(answers) and is_list(wrong) <-
           AI.json([%{text: verification_prompt(content, tasks)}],
             temperature: 0.0,
             schema: schema,
             thinking: "high",
             timeout: 100_000,
             purpose: purpose,
             models: Application.fetch_env!(:one_conc, :ai_verifier_models)
           ) do
      answers = for %{"id" => id} = answer <- answers, into: %{}, do: {id, answer}

      good =
        for {id, task} <- tasks,
            answers[id]["ambiguous"] == false and Lesson.correct?(task, answers[id]["answer"]),
            into: MapSet.new(),
            do: id

      cond do
        # Explicação errada condena a aula inteira: os blocos dependem uns dos outros.
        wrong != [] ->
          Logger.info("Aula descartada: explicação reprovada na conferência")
          {:error, :lesson_rejected}

        MapSet.size(good) < @min_kept * length(tasks) ->
          Logger.info(
            "Aula descartada: #{MapSet.size(good)} de #{length(tasks)} tarefas aprovadas"
          )

          {:error, :lesson_rejected}

        true ->
          keep(content, good)
      end
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  defp keep(content, good) do
    blocks =
      for {block, n} <- Enum.with_index(content["blocks"], 1),
          do: if("b#{n}" in good, do: block, else: %{block | "task" => nil})

    challenge =
      for {task, n} <- Enum.with_index(content["challenge"], 1), "d#{n}" in good, do: task

    if length(challenge) >= @min_challenge,
      do: {:ok, %{content | "blocks" => blocks, "challenge" => challenge}},
      else: {:error, :lesson_rejected}
  end

  # --- Pedidos à IA -------------------------------------------------------------------------

  defp schema do
    task = %{
      type: {:enum, Lesson.task_types()},
      prompt: :string,
      options: {:list, :string},
      correct: :integer,
      hint: :string,
      explanation: :string
    }

    AI.schema(%{
      title: :string,
      goal: :string,
      blocks: {:list, %{title: :string, explanation: :string, example: :string, task: task}},
      challenge: {:list, task},
      summary: {:list, :string},
      sources: {:list, :integer}
    })
  end

  defp prompt(subject, topic, format, sources) do
    """
    Você é professor de uma escola para concursos públicos no Brasil. Escreva uma aula sobre
    "#{topic}", da disciplina "#{subject.name}", para um aluno que estuda sozinho.
    #{format.tone}

    ESTRUTURA
    - "title": título curto. "goal": o que o aluno saberá fazer ao terminar, em uma frase.
    - "blocks": exatamente #{format.blocks} blocos, cada um com uma única ideia, do mais simples
      ao mais difícil. "explanation" tem #{format.words} palavras; "example" é um caso concreto.
    - Cada bloco termina com uma mini tarefa ("task") que só exige o que já foi ensinado.
    - "challenge": #{format.challenge} tarefas novas, no nível da prova, que misturam os blocos.
    - "summary": 3 a 6 frases curtas para revisar depois.

    TIPOS DE TAREFA (varie)
    - "escolha": pergunta com 3 ou 4 "options"; "correct" é o número da certa, a partir de 1.
    - "julgar": afirmação para julgar; "options" vazia; "correct" 1 para Certo e 2 para Errado.
    - "completar": frase com ____ e 3 ou 4 "options" para a lacuna; "correct" é o número da certa.
    - "ordenar": "options" traz 3 a 5 etapas JÁ NA ORDEM CERTA; "correct" 1. Só use quando a
      ordem for objetiva, como as fases de um procedimento.
    - "hint": uma dica que ajuda sem entregar a resposta. "explanation": por que a certa é a certa.

    REGRAS
    - Português do Brasil com ortografia impecável e TODOS os acentos e cedilhas (não, você,
      investigação). Texto sem acentos é recusado.
    - Se a regra geral tem exceção em lei especial que costuma cair, como prazos diferentes na
      Justiça Federal, ensine as duas.
    - Frases curtas, sem jargão que não tenha sido explicado.
    - Texto simples, sem Markdown.
    - Não invente lei, artigo, prazo, súmula ou decisão. Na dúvida, ensine outro ponto do tópico.
    - Trecho de lei nas FONTES é o texto oficial e vale mais que a sua memória.
    - Uma única resposta certa por tarefa, sem ambiguidade.
    - "sources": números das fontes usadas (lista vazia se nenhuma).

    FONTES:
    #{sources |> Enum.with_index(1) |> Enum.map_join("\n", fn {s, i} -> "[#{i}] #{s.source_reference}: #{s.content_excerpt}" end)}
    """
  end

  defp verification_prompt(content, tasks) do
    blocks =
      content["blocks"]
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {b, n} ->
        "BLOCO #{n}: #{b["title"]}\n#{b["explanation"]}\nExemplo: #{b["example"]}"
      end)

    items =
      Enum.map_join(tasks, "\n\n", fn {id, task} ->
        options =
          task["options"]
          |> Enum.with_index(1)
          |> Enum.map_join("\n", fn {o, n} -> "#{n}) #{o}" end)

        "TAREFA #{id} (#{task["type"]}): #{task["prompt"]}\n#{options}"
      end)

    """
    Confira com rigor esta aula para concurso público no Brasil.
    1. Em "wrongBlocks", liste o número de cada bloco com erro de conteúdo, regra que não está
       vigente ou lei, artigo, prazo ou decisão inventados. Lista vazia se todos estão certos.
    2. Resolva cada tarefa por conta própria. "answer" traz o número da opção certa; em
       "ordenar", os números de todas as opções na ordem correta. "ambiguous" é true se houver
       mais de uma resposta defensável ou nenhuma.

    #{blocks}

    #{items}
    """
  end
end
