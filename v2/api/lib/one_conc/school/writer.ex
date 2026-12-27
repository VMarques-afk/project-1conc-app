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
      words: "90 a 130",
      tone:
        "Vá direto ao que mais cai em prova: regra, exceção e pegadinha, sem perder a clareza."
    },
    "completa" => %{
      blocks: 5,
      challenge: 4,
      sources: 6,
      words: "130 a 190",
      tone: "Explique o porquê de cada regra e mostre como ela aparece em prova."
    },
    "detalhada" => %{
      blocks: 6,
      challenge: 5,
      sources: 8,
      words: "180 a 260",
      tone:
        "Ensine desde o zero, como em uma escola: comece pela ideia mais simples, defina cada " <>
          "termo novo, faça comparações do dia a dia e avance aos poucos até o nível da prova."
    }
  }

  # Menos que isto e a aula fica sem prática suficiente.
  @min_kept 0.6
  @min_challenge 2
  @min_pages 3

  @doc "Uma aula reprovada na conferência é reescrita do zero uma vez."
  def write(subject, topic, depth, purpose) do
    models = Application.fetch_env!(:one_conc, :ai_question_models)

    # A segunda tentativa começa por outro modelo, que não tende a repetir o mesmo erro.
    with {:error, reason} when reason in [:lesson_rejected, :invalid_ai_response] <-
           attempt(subject, topic, depth, purpose, models),
         do: attempt(subject, topic, depth, purpose, Enum.reverse(models))
  end

  defp attempt(subject, topic, depth, purpose, models) do
    format = Map.fetch!(@formats, depth)

    # O acervo é de leis: para os livros de base, só atrapalharia.
    sources =
      if subject.area == "base",
        do: [],
        else: Knowledge.search(subject.name, topic, format.sources, purpose: purpose)

    with {:ok, raw, model} <-
           AI.json([%{text: prompt(subject, topic, format, sources)}],
             temperature: 0.5,
             schema: schema(),
             timeout: 100_000,
             purpose: purpose,
             models: models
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
          "opening" => clean(block["opening"]),
          "explanation" => String.trim(text),
          "figure" => Lesson.build_figure(block["figure"]),
          "example" => clean(block["example"]),
          "terms" =>
            for(
              %{"term" => term, "meaning" => meaning} <- List.wrap(block["terms"]),
              is_binary(term) and is_binary(meaning),
              do: %{"term" => String.trim(term), "meaning" => String.trim(meaning)}
            ),
          "remember" => clean(block["remember"]),
          "task" => question(block["task"]),
          "reinforcements" =>
            for(
              %{"explanation" => again} = item <- List.wrap(block["reinforcements"]),
              is_binary(again) and String.length(again) >= 40,
              do: %{
                "explanation" => String.trim(again),
                "example" => clean(item["example"]),
                "task" => question(item["task"])
              }
            )
        }
      end

    figures = Enum.count(blocks, & &1["figure"])
    challenge = challenge |> Enum.map(&Lesson.build_task/1) |> Enum.reject(&is_nil/1)
    summary = for item <- List.wrap(raw["summary"]), is_binary(item), do: String.trim(item)

    if length(blocks) >= format.blocks - 1 and length(challenge) >= @min_challenge and
         figures * 2 >= length(blocks) do
      {:ok, String.slice(title, 0, 200),
       %{
         "version" => Lesson.version(),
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

  # As perguntas das páginas são sempre de múltipla escolha.
  defp question(raw) when is_map(raw),
    do: raw |> Map.put("type", "escolha") |> Lesson.build_task()

  defp question(_missing), do: nil

  defp clean(value) when is_binary(value), do: String.trim(value)
  defp clean(_missing), do: ""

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
    tasks = page_tasks(content) ++ Lesson.challenge_tasks(%Lesson{content: content})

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

  # Todas as perguntas escritas, inclusive de página cuja primeira pergunta veio malformada.
  defp page_tasks(content) do
    for {block, n} <- Enum.with_index(content["blocks"], 1),
        {task, i} <- Enum.with_index([block["task"] | reinforcement_tasks(block)]),
        task != nil,
        do: {if(i == 0, do: "b#{n}", else: "b#{n}r#{i}"), task}
  end

  defp reinforcement_tasks(block), do: Enum.map(block["reinforcements"], & &1["task"])

  defp keep(content, good) do
    blocks =
      for {block, n} <- Enum.with_index(content["blocks"], 1) do
        extra =
          for {r, i} <- Enum.with_index(block["reinforcements"], 1), "b#{n}r#{i}" in good, do: r

        extra = if "b#{n}" in good, do: drop_repeated(extra, block["task"]), else: extra

        # Sem a primeira pergunta, a de um reforço ocupa o lugar dela.
        if "b#{n}" in good,
          do: %{block | "reinforcements" => extra},
          else: %{
            block
            | "task" => extra |> List.first(%{}) |> Map.get("task"),
              "reinforcements" => Enum.drop(extra, 1)
          }
      end

    challenge =
      for {task, n} <- Enum.with_index(content["challenge"], 1), "d#{n}" in good, do: task

    # Toda página precisa de uma pergunta e de pelo menos um reforço para quem errar.
    # Uma página fraca sai do capítulo; mais que isso, ele é reescrito.
    strong = Enum.reject(blocks, &(&1["task"] == nil or &1["reinforcements"] == []))
    weak = length(blocks) - length(strong)

    if weak <= 1 and length(strong) >= @min_pages and length(challenge) >= @min_challenge do
      {:ok, %{content | "blocks" => strong, "challenge" => challenge}}
    else
      Logger.info("Aula descartada: #{weak} páginas sem perguntas suficientes")
      {:error, :lesson_rejected}
    end
  end

  # A resposta da pergunta anterior já foi mostrada: repeti-la no reforço não ensina nada.
  defp drop_repeated(reinforcements, task),
    do: Enum.reject(reinforcements, &(right(&1["task"]) == right(task)))

  defp right(%{"options" => options, "answer" => [n | _]}),
    do: options |> Enum.at(n - 1) |> String.downcase() |> String.replace(~r/[^\p{L}\d]+/u, " ")

  # --- Pedidos à IA -------------------------------------------------------------------------

  defp schema do
    question = %{
      prompt: :string,
      options: {:list, :string},
      correct: :integer,
      explanation: :string
    }

    task = Map.merge(question, %{type: {:enum, Lesson.task_types()}, hint: :string})

    figure = %{
      type: {:enum, Lesson.figure_types()},
      title: :string,
      items:
        {:list,
         %{icon: {:enum, Lesson.people() ++ Lesson.objects()}, label: :string, text: :string}}
    }

    AI.schema(%{
      title: :string,
      goal: :string,
      blocks:
        {:list,
         %{
           title: :string,
           opening: :string,
           explanation: :string,
           figure: figure,
           example: :string,
           terms: {:list, %{term: :string, meaning: :string}},
           remember: :string,
           task: question,
           reinforcements: {:list, %{explanation: :string, example: :string, task: question}}
         }},
      challenge: {:list, task},
      summary: {:list, :string},
      sources: {:list, :integer}
    })
  end

  defp prompt(subject, topic, format, sources) do
    """
    Você escreve livros didáticos ilustrados, fáceis e acolhedores, para concursos públicos no
    Brasil. Escreva o capítulo "#{topic}", do livro de "#{subject.name}", para um aluno que
    estuda sozinho e talvez nunca tenha visto o assunto. #{format.tone}

    ESTRUTURA
    - "title": título curto. "goal": o que o aluno saberá fazer ao terminar, em uma frase.
    - Antes de escrever, liste para si o que as provas mais cobram deste capítulo. As páginas
      precisam cobrir esses pontos, com os nomes técnicos, e não só a introdução do assunto.
    - "blocks": exatamente #{format.blocks} páginas, cada uma com uma única ideia, da mais simples
      à mais difícil. Cada página tem:
      - "opening": uma ou duas frases que despertam a curiosidade com algo do dia a dia.
      - "explanation": a matéria ensinada em #{format.words} palavras, em 2 a 4 parágrafos curtos
        separados por linha em branco. Diga o que é, como funciona e por que é assim. Respeite o
        número de palavras: página curta demais não ensina.
      - "figure": o desenho da página (veja FIGURAS). Precisa ajudar a entender aquela ideia.
      - "example": um caso concreto resolvido.
      - "terms": 1 a 3 palavras novas da página, com o significado em linguagem simples.
      - "remember": a frase que o aluno deve guardar.
      - "task": pergunta de múltipla escolha com 4 "options", que só exige o que a página ensinou.
      - "reinforcements": exatamente 2 reforços para quem errar. Cada um explica a mesma ideia de
        um jeito NOVO e mais simples (40 a 80 palavras, com outra comparação) e se entende
        sozinho: não diga "aqui" nem "essa impressora" sem ter apresentado a situação. Traz outro exemplo
        e uma pergunta também com 4 "options". Essa pergunta parte de um CASO novo e tem outra
        resposta certa: o aluno acabou de ver a resposta da anterior, e repeti-la não ensina.
    - "challenge": #{format.challenge} tarefas novas, no nível da prova, que misturam as páginas.
    - "summary": 3 a 6 frases curtas para revisar depois.

    FIGURAS (varie os tipos; use "cena" em pelo menos uma página)
    - "fluxo": etapas em sequência. "ciclo": etapas que voltam ao começo.
    - "lados": 2 ou 3 coisas comparadas lado a lado.
    - "mapa": ideia central ("title") e suas partes.
    - "linha_do_tempo": fatos em ordem de data. "piramide": hierarquia, do topo para a base.
    - "cena": quadrinho em que 2 a 4 falas mostram a ideia; "label" é quem fala e "text", a fala.
      Só pessoas falam; para objetos e programas, use outro tipo.
    - "items": 2 a 5 itens. "label" tem até 5 palavras; "text", uma frase curta.
    - "icon" em "cena" é uma pessoa: #{Enum.join(Lesson.people(), ", ")}. Nas demais, é um
      objeto: #{Enum.join(Lesson.objects(), ", ")}.

    PERGUNTAS
    - "correct" é o número da opção certa, a partir de 1. "explanation" diz, em tom amigo, por que
      ela é a certa. Nunca cite a posição ou a letra da opção, porque a ordem muda na tela.
    - Em "challenge", varie o "type":
      - "escolha": 4 "options". "completar": frase com ____ e 3 ou 4 "options" para a lacuna.
      - "julgar": afirmação; "options" vazia; "correct" 1 para Certo e 2 para Errado.
      - "ordenar": "options" traz 3 a 5 etapas JÁ NA ORDEM CERTA; "correct" 1. Só use quando a
        ordem for objetiva, como as fases de um procedimento.
      - "hint": uma dica que ajuda sem entregar a resposta.
    - Opções erradas plausíveis, com os enganos que os alunos cometem, e nunca absurdas.
    - Uma única resposta certa por pergunta, sem ambiguidade.

    REGRAS
    - Português do Brasil com ortografia impecável e TODOS os acentos e cedilhas (não, você,
      investigação). Texto sem acentos é recusado.
    - Frases curtas, como quem conversa. Não use termo técnico sem explicar.
    - Não saia do assunto do capítulo nem da disciplina.
    - Se a regra geral tem exceção em lei especial que costuma cair, como prazos diferentes na
      Justiça Federal, ensine as duas.
    - Texto simples, sem Markdown.
    - Não invente lei, artigo, prazo, súmula ou decisão. Na dúvida, ensine outro ponto do tópico.
    - Trecho de lei nas FONTES é o texto oficial e vale mais que a sua memória. Ignore as fontes
      que não tratam deste capítulo.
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
        """
        BLOCO #{n}: #{b["title"]}
        #{b["opening"]}
        #{b["explanation"]}
        #{figure_text(b["figure"])}
        Exemplo: #{b["example"]}
        #{Enum.map_join(b["terms"], "\n", &"#{&1["term"]}: #{&1["meaning"]}")}
        Guarde: #{b["remember"]}
        #{Enum.map_join(b["reinforcements"], "\n", &"Reforço: #{&1["explanation"]} #{&1["example"]}")}
        """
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
       vigente, lei, artigo, prazo ou decisão inventados, assunto de outra disciplina ou frase
       sem sentido. Inclui a figura e os reforços. Lista vazia se todos estão certos.
    2. Resolva cada tarefa por conta própria. "answer" traz o número da opção certa; em
       "ordenar", os números de todas as opções na ordem correta. "ambiguous" é true se houver
       mais de uma resposta defensável ou nenhuma.

    #{blocks}

    #{items}
    """
  end

  defp figure_text(nil), do: ""

  defp figure_text(figure),
    do:
      "Figura (#{figure["type"]}): #{figure["title"]}. " <>
        Enum.map_join(figure["items"], " ", &"#{&1["label"]}: #{&1["text"]}")
end
