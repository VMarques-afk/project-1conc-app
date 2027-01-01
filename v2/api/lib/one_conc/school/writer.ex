defmodule OneConc.School.Writer do
  @moduledoc """
  Escreve um capítulo a partir do plano de ensino do tópico e do acervo, e só o grava se um segundo modelo, sem ver o gabarito,
  concordar com as explicações e resolver as tarefas com a mesma resposta. No fim, um modelo mais
  forte compara o gabarito com o que a página ensina (`Review`).
  """
  import Ecto.Query
  require Logger
  alias OneConc.AI
  alias OneConc.Content.Knowledge
  alias OneConc.Repo
  alias OneConc.School.{Accents, Lesson, Professor, Review, Syllabus}

  @formats %{
    "rapida" => %{
      parts: 1,
      blocks: 4,
      challenge: 4,
      sources: 5,
      words: {90, 130},
      tone:
        "Vá direto ao que mais cai em prova: regra, exceção e pegadinha, sem perder a clareza."
    },
    "completa" => %{
      parts: 2,
      blocks: 3,
      challenge: 4,
      sources: 6,
      words: {170, 240},
      tone: "Explique o porquê de cada regra e mostre como ela aparece em prova."
    },
    "detalhada" => %{
      parts: 2,
      blocks: 3,
      challenge: 5,
      sources: 8,
      words: {250, 350},
      tone: "Há tempo para ensinar com calma: explique cada passo do raciocínio."
    }
  }

  @teaching %{
    1 =>
      "O aluno estuda sozinho e talvez nunca tenha visto o assunto. Comece pela ideia mais " <>
        "simples, defina cada termo novo, faça comparações do dia a dia e avance aos poucos.",
    2 =>
      "O aluno já domina os fundamentos: não os repita, apenas parta deles. Trabalhe como um " <>
        "professor universitário: requisitos, classificações, exceções, diferenças entre " <>
        "institutos parecidos e o porquê de cada regra, sempre com clareza.",
    3 =>
      "O aluno já domina a teoria e quer passar na prova. Use casos que combinam vários pontos, " <>
        "mostre como a banca transforma a regra em armadilha e ensine a resolver passo a passo."
  }

  # Texto muito abaixo do pedido é aula rasa, e não material de estudo.
  @min_words 0.7

  # Menos que isto e a aula fica sem prática suficiente.
  @min_kept 0.6
  @min_challenge 2
  @min_pages 2

  @doc "Uma aula reprovada na conferência é reescrita do zero uma vez."
  def write(subject, topic, depth, level, purpose) do
    models = Application.fetch_env!(:one_conc, :ai_question_models)

    with {:ok, plan} <- Syllabus.fetch(subject, topic, purpose) do
      job = %{
        subject: subject,
        topic: topic,
        depth: depth,
        level: level,
        format: Map.fetch!(@formats, depth),
        plan: plan.levels,
        purpose: purpose
      }

      # Em metades, cada página ganha espaço para ser ensinada de verdade, a conferência olha
      # menos texto por vez e um erro só faz reescrever a metade dele.
      parts =
        job
        |> parts()
        |> Task.async_stream(&write_part(&1, models), timeout: :infinity)
        |> Enum.map(fn {:ok, result} -> result end)

      with nil <- Enum.find(parts, &match?({:error, _reason}, &1)),
           do: parts |> Enum.map(&elem(&1, 1)) |> join(job) |> save()
    end
  end

  defp parts(%{format: format} = job) do
    pages = job.plan[to_string(job.level)]["pages"]

    chunks = if format.parts == 1, do: [pages], else: Enum.chunk_every(pages, 3, 3, [])

    for {chunk, index} <- Enum.with_index(chunks, 1) do
      others = pages -- chunk
      blocks = min(length(chunk), format.blocks)
      Map.merge(job, %{pages: chunk, siblings: others, blocks: blocks, part: index})
    end
  end

  # A segunda tentativa começa por outro modelo e sabe o que o conferente reprovou.
  defp write_part(part, models) do
    case attempt(part, models) do
      {:error, {:wrong, problems}} ->
        part |> Map.put(:problems, problems) |> attempt(Enum.reverse(models)) |> plain_error()

      {:error, reason} when reason in [:lesson_rejected, :invalid_ai_response] ->
        part |> attempt(Enum.reverse(models)) |> plain_error()

      result ->
        result
    end
  end

  defp plain_error({:error, {:wrong, _problems}}), do: {:error, :lesson_rejected}
  defp plain_error(result), do: result

  defp attempt(part, models) do
    %{subject: subject, topic: topic, purpose: purpose} = part

    # O acervo é de leis: para os livros de base, só atrapalharia.
    sources =
      if subject.area == "base" or part.plan["law"] == false,
        do: [],
        else:
          Knowledge.search(
            subject.name,
            Enum.join([topic | Enum.map(part.pages, & &1["title"])], ". "),
            part.format.sources,
            purpose: purpose
          )

    with {:ok, raw, model} <-
           AI.json([%{text: prompt(part, sources)}],
             temperature: 0.5,
             schema: schema(),
             timeout: 150_000,
             patience: 2,
             purpose: purpose,
             models: models
           ),
         raw = Accents.restore(raw, purpose),
         {:ok, title, content} <- parse(raw, part),
         :ok <- check_length(content, part.format),
         :ok <- check_spelling(title, content),
         {:ok, content} <- verify(content, model, purpose),
         {:ok, content} <- Review.check(title, content, model, purpose) do
      used =
        for index <- List.wrap(raw["sources"]),
            is_integer(index) and index > 0,
            source = Enum.at(sources, index - 1),
            do: source

      {:ok, %{title: title, content: content, sources: used, model: model}}
    end
  end

  defp join([first | _] = parts, job) do
    contents = Enum.map(parts, & &1.content)
    sources = Enum.flat_map(parts, & &1.sources)

    # As páginas da segunda metade continuam a numeração da primeira.
    {challenge, _pages} =
      Enum.flat_map_reduce(contents, 0, fn content, offset ->
        tasks =
          for task <- content["challenge"],
              do: if(task["page"], do: %{task | "page" => task["page"] + offset}, else: task)

        {tasks, offset + length(content["blocks"])}
      end)

    %Lesson{
      subject_id: job.subject.id,
      topic: job.topic,
      depth: job.depth,
      level: job.level,
      title: first.title,
      content: %{
        "version" => Lesson.version(),
        "reviewed" => first.content["reviewed"],
        "goal" => job.plan[to_string(job.level)]["goal"],
        "blocks" => Enum.flat_map(contents, & &1["blocks"]),
        "challenge" => challenge,
        "summary" => Enum.flat_map(contents, & &1["summary"])
      },
      source_references: sources |> Enum.map(& &1.source_reference) |> Enum.uniq(),
      chunk_ids: sources |> Enum.map(& &1.id) |> Enum.uniq(),
      source_model: first.model
    }
  end

  defp save(lesson) do
    Repo.transaction(fn ->
      # Só chega aqui sem versão válida: a que existir usa trecho que deixou de valer.
      Repo.update_all(
        from(l in Lesson,
          where:
            l.subject_id == ^lesson.subject_id and l.topic == ^lesson.topic and
              l.depth == ^lesson.depth and l.level == ^lesson.level and l.is_active
        ),
        set: [is_active: false]
      )

      Repo.insert!(lesson)
    end)
  end

  defp parse(
         %{"title" => title, "blocks" => blocks, "challenge" => challenge} = raw,
         part
       )
       when is_binary(title) and is_list(blocks) and is_list(challenge) do
    blocks =
      for %{"title" => heading, "explanation" => text} = block <- blocks,
          is_binary(heading) and is_binary(text) and String.length(text) >= 80 do
        %{
          "title" => String.trim(heading),
          "opening" => clean(block["opening"]),
          "explanation" => String.trim(text),
          "figure" => Lesson.build_figure(block["figure"]),
          "example" => clean(block["example"]),
          "detail" =>
            block["detail"] |> clean() |> String.replace(~r/\Apara ir mais fundo:?\s*/iu, ""),
          "solved" => solved(block["solved"]),
          "pitfall" => clean(block["pitfall"]),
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

    # Se uma página malformada já caiu, a numeração da IA não vale mais.
    intact? = length(blocks) == length(raw["blocks"])
    figures = Enum.count(blocks, & &1["figure"])

    challenge =
      for raw <- challenge, task = Lesson.build_task(raw), do: with_page(task, raw, intact?)

    summary = for item <- List.wrap(raw["summary"]), is_binary(item), do: String.trim(item)

    if length(blocks) >= part.blocks - 1 and length(challenge) >= @min_challenge and
         figures * 2 >= length(blocks) do
      {:ok, String.slice(title, 0, 200),
       %{
         "blocks" => blocks,
         "challenge" => challenge,
         "summary" => Enum.take(summary, 5)
       }}
    else
      {:error, :invalid_ai_response}
    end
  end

  defp parse(_raw, _part), do: {:error, :invalid_ai_response}

  # As perguntas das páginas são sempre de múltipla escolha.
  defp question(raw) when is_map(raw),
    do: raw |> Map.put("type", "escolha") |> Lesson.build_task()

  defp question(_missing), do: nil

  # A página que ensina o que a tarefa cobra: é o que o Professor manda reler.
  defp with_page(task, %{"page" => page}, true) when is_integer(page) and page > 0,
    do: Map.put(task, "page", page)

  defp with_page(task, _raw, _intact?), do: task

  defp solved(%{"question" => question, "steps" => steps, "conclusion" => answer})
       when is_binary(question) and is_list(steps) and is_binary(answer) do
    steps = for step <- steps, is_binary(step) and String.trim(step) != "", do: String.trim(step)

    # "Assinale a opção correta" sem as opções não é uma questão.
    if String.trim(question) != "" and String.trim(answer) != "" and steps != [] and
         not (question =~ ~r/\b(assinale|marque|indique) a (opç|altern)/iu),
       do: %{
         "question" => String.trim(question),
         "steps" => steps,
         "conclusion" => String.trim(answer)
       }
  end

  defp solved(_missing), do: nil

  defp check_length(content, %{words: {min, _max}}) do
    words =
      for block <- content["blocks"],
          do:
            [block["explanation"], block["detail"]]
            |> Enum.join(" ")
            |> String.split()
            |> length()

    average = Enum.sum(words) / length(words)

    if average >= min * @min_words do
      :ok
    else
      Logger.info("Aula descartada: média de #{round(average)} palavras por página")

      {:error,
       {:wrong,
        [
          "As páginas ficaram rasas, com #{round(average)} palavras em média somando \"explanation\" " <>
            "e \"detail\". Desenvolva mais cada ponto, com raciocínio e exemplos."
        ]}}
    end
  end

  defp clean(value) when is_binary(value), do: String.trim(value)
  defp clean(_missing), do: ""

  defp check_spelling(title, content) do
    if Lesson.unaccented_part?(content) or
         Lesson.unaccented?(Enum.join([title, Jason.encode!(content)], " ")) do
      Logger.info("Aula descartada: texto sem acentos")
      {:error, :lesson_rejected}
    else
      :ok
    end
  end

  # --- Conferência --------------------------------------------------------------------------

  defp verify(content, writer, purpose) do
    tasks = tasks(content)

    schema =
      AI.schema(%{
        tasks: {:list, %{id: :string, answer: {:list, :integer}, ambiguous: :boolean}},
        wrongBlocks: {:list, :integer},
        problems: {:list, :string}
      })

    with {:ok, %{"tasks" => answers, "wrongBlocks" => wrong} = report, _model}
         when is_list(answers) and is_list(wrong) <-
           AI.json([%{text: verification_prompt(content, tasks)}],
             temperature: 0.0,
             schema: schema,
             thinking: "high",
             timeout: 120_000,
             patience: 2,
             purpose: purpose,
             models: AI.verifiers(writer)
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
          problems = for p <- List.wrap(report["problems"]), is_binary(p), do: p
          Logger.info("Aula descartada na conferência: #{Enum.join(problems, " | ")}")
          {:error, {:wrong, Enum.take(problems, 6)}}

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

  @doc "Todas as perguntas do capítulo, com o nome usado nas conferências."
  def tasks(content),
    do: page_tasks(content) ++ Lesson.challenge_tasks(%Lesson{content: content})

  # Todas as perguntas escritas, inclusive de página cuja primeira pergunta veio malformada.
  defp page_tasks(content) do
    for {block, n} <- Enum.with_index(content["blocks"], 1),
        {task, i} <- Enum.with_index([block["task"] | reinforcement_tasks(block)]),
        task != nil,
        do: {if(i == 0, do: "b#{n}", else: "b#{n}r#{i}"), task}
  end

  defp reinforcement_tasks(block), do: Enum.map(block["reinforcements"], & &1["task"])

  @doc "Retira as perguntas reprovadas; recusa o capítulo que ficaria sem prática suficiente."
  def keep(content, good) do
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
    kept =
      for {block, n} <- Enum.with_index(blocks, 1),
          block["task"] != nil and block["reinforcements"] != [],
          do: {block, n}

    strong = Enum.map(kept, &elem(&1, 0))
    challenge = renumber(challenge, Enum.map(kept, &elem(&1, 1)))
    weak = length(blocks) - length(strong)

    if weak <= 1 and length(strong) >= @min_pages and length(challenge) >= @min_challenge do
      {:ok, %{content | "blocks" => strong, "challenge" => challenge}}
    else
      Logger.info("Aula descartada: #{weak} páginas sem perguntas suficientes")
      {:error, :lesson_rejected}
    end
  end

  # Se uma página saiu, as seguintes mudam de número.
  defp renumber(challenge, kept) do
    for task <- challenge do
      case Enum.find_index(kept, &(&1 == task["page"])) do
        nil -> Map.delete(task, "page")
        index -> %{task | "page" => index + 1}
      end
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

    task =
      Map.merge(question, %{type: {:enum, Lesson.task_types()}, hint: :string, page: :integer})

    figure = %{
      type: {:enum, Lesson.figure_types()},
      title: :string,
      items:
        {:list,
         %{icon: {:enum, Lesson.people() ++ Lesson.objects()}, label: :string, text: :string}}
    }

    AI.schema(%{
      title: :string,
      blocks:
        {:list,
         %{
           title: :string,
           opening: :string,
           explanation: :string,
           figure: figure,
           example: :string,
           detail: :string,
           solved: %{question: :string, steps: {:list, :string}, conclusion: :string},
           pitfall: :string,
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

  defp prompt(%{subject: subject, format: format, level: level} = part, sources) do
    {min, max} = format.words
    goal = part.plan[to_string(level)]["goal"]

    """
    Você é um professor universitário que escreve livros didáticos ilustrados, claros e
    acolhedores, para concursos públicos no Brasil. O capítulo é "#{part.topic}", nível
    #{level} de #{Professor.top()} (#{Professor.name(level)}), do livro de "#{subject.name}".
    #{@teaching[level]} #{format.tone}

    VOCÊ ESCREVE ESTAS PÁGINAS
    Objetivo do capítulo: #{goal}
    #{part.pages |> Enum.with_index(1) |> Enum.map_join("\n", fn {p, n} -> "Página #{n}: #{p["title"]}. Pontos: #{Enum.join(p["points"], "; ")}." end)}
    #{others(part)}
    #{problems(part)}

    ESTRUTURA
    - "title": título curto do capítulo inteiro.
    - "blocks": exatamente #{part.blocks} páginas, na ordem acima, e TODOS os pontos listados
      ensinados de verdade, e não só citados. #{if part.blocks < length(part.pages), do: "Como são menos páginas que o plano, junte ideias vizinhas e priorize o que mais cai."}
      Cada página tem:
      - "opening": uma ou duas frases que despertam a curiosidade com algo do dia a dia.
      - "explanation": a matéria ensinada em #{min} a #{max} palavras, em 3 a 5 parágrafos curtos
        separados por linha em branco. Diga o que é, como funciona e por que é assim. Respeite o
        número de palavras: página curta demais não ensina e é recusada. Dê a definição precisa,
        os requisitos ou etapas e o raciocínio, e não frases gerais como "é muito importante".
      - "figure": o desenho da página (veja FIGURAS). Precisa ajudar a entender aquela ideia.
      - "example": um caso concreto resolvido.
      - "detail": #{detail(level)}
      - "solved": #{solved_rule(level)}
      - "pitfall": como a banca costuma enganar neste ponto e como não cair, em 1 a 3 frases.
      - "terms": 1 a 3 palavras novas da página, com o significado em linguagem simples.
      - "remember": a frase que o aluno deve guardar.
      - "task": pergunta de múltipla escolha com 4 "options", que só exige o que a página ensinou.
      - "reinforcements": exatamente 2 reforços para quem errar. Cada um explica a mesma ideia de
        um jeito NOVO e mais simples (40 a 80 palavras, com outra comparação) e se entende
        sozinho: não diga "aqui" nem "essa impressora" sem ter apresentado a situação. Traz outro exemplo
        e uma pergunta também com 4 "options". Essa pergunta parte de um CASO novo e tem outra
        resposta certa: o aluno acabou de ver a resposta da anterior, e repeti-la não ensina.
    - "challenge": #{format.challenge} tarefas novas, #{challenge_rule(level)}, que juntas cobrem
      as suas páginas. "page" é o número da página que ensina o que a tarefa cobra.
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
    - Matéria de cálculo ou método: mostre a conta ou o passo a passo com números reais.
    - Se houver divergência relevante na doutrina ou na jurisprudência, diga que ela existe e qual
      posição as provas adotam.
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

  defp problems(%{problems: [_ | _] = problems}),
    do:
      "UMA VERSÃO ANTERIOR FOI REPROVADA PELO REVISOR. Não repita estes erros:\n" <>
        Enum.map_join(problems, "\n", &"- #{&1}")

  defp problems(_first_attempt), do: ""

  # O que está em outras páginas, para não repetir nem deixar buraco.
  defp others(%{plan: plan, level: level} = part) do
    for {name, pages} <- [
          {"OUTRAS PÁGINAS DESTE CAPÍTULO (escritas por outro professor; não as ensine)",
           part.siblings},
          {"JÁ ENSINADO NO NÍVEL ANTERIOR (não repita)", plan[to_string(level - 1)]["pages"]},
          {"FICA PARA O PRÓXIMO NÍVEL", plan[to_string(level + 1)]["pages"]}
        ],
        pages not in [nil, []],
        into: "",
        do: "#{name}: #{Enum.map_join(pages, "; ", & &1["title"])}.\n"
  end

  defp detail(1),
    do:
      "em 60 a 100 palavras, de onde vem a regra ou por que ela existe, sem repetir a explicação."

  defp detail(_level),
    do:
      "em 90 a 150 palavras, sem repetir a explicação, o que um livro acadêmico traria a mais " <>
        "neste ponto: fundamento, distinção fina, posição consolidada ou caso-limite."

  defp solved_rule(1),
    do:
      "deixe \"question\" e \"conclusion\" vazios e \"steps\" sem itens, salvo se houver cálculo."

  defp solved_rule(_level),
    do:
      "questão resolvida, no estilo das bancas. \"question\": um caso concreto com nomes e " <>
        "dados e uma pergunta direta ou afirmação para julgar, que se resolve sem opções (nunca " <>
        "\\\"assinale a opção\\\"); \"steps\": 3 a 5 passos aplicados aos dados do caso, um por item; \"conclusion\": o resultado e por quê."

  defp challenge_rule(1), do: "do fácil ao médio"

  defp challenge_rule(2),
    do:
      "do médio ao difícil (a maioria parte de um caso ou de uma conta e exige aplicar a regra; " <>
        "no máximo uma cobra só definição)"

  defp challenge_rule(3),
    do:
      "difíceis, no nível real da prova (casos que exigem combinar regras e exceções; nenhuma " <>
        "cobra só definição)"

  @doc "As páginas como o aluno as lê, para as conferências."
  def pages_text(content) do
    content["blocks"]
    |> Enum.with_index(1)
    |> Enum.map_join("\n\n", fn {b, n} ->
      """
      BLOCO #{n}: #{b["title"]}
      #{b["opening"]}
      #{b["explanation"]}
      #{figure_text(b["figure"])}
      Exemplo: #{b["example"]}
      Para ir mais fundo: #{b["detail"]}
      #{solved_text(b["solved"])}
      Pegadinha: #{b["pitfall"]}
      #{Enum.map_join(b["terms"], "\n", &"#{&1["term"]}: #{&1["meaning"]}")}
      Guarde: #{b["remember"]}
      #{Enum.map_join(b["reinforcements"], "\n", &"Reforço: #{&1["explanation"]} #{&1["example"]}")}
      """
    end)
  end

  defp verification_prompt(content, tasks) do
    blocks = pages_text(content)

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
       sem sentido. Inclui a figura, a questão resolvida, a
       pegadinha e os reforços. Lista vazia se todos estão certos. Simplificação didática
       que não leva o aluno a errar não é erro. Em "problems", diga em uma frase, para cada
       bloco listado, o que está errado e qual é o certo.
    2. Resolva cada tarefa por conta própria. "answer" traz o número da opção certa; em
       "ordenar", os números de todas as opções na ordem correta. "ambiguous" é true se houver
       mais de uma resposta defensável ou nenhuma.

    #{blocks}

    #{items}
    """
  end

  defp solved_text(nil), do: ""

  defp solved_text(solved),
    do:
      "Questão resolvida: #{solved["question"]} #{Enum.join(solved["steps"], " ")} " <>
        "Conclusão: #{solved["conclusion"]}"

  defp figure_text(nil), do: ""

  defp figure_text(figure),
    do:
      "Figura (#{figure["type"]}): #{figure["title"]}. " <>
        Enum.map_join(figure["items"], " ", &"#{&1["label"]}: #{&1["text"]}")
end
