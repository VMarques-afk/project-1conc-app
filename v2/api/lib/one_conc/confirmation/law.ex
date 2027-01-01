defmodule OneConc.Confirmation.Law do
  @moduledoc """
  Motor das matérias de Direito. Só o texto oficial em vigor prova uma resposta. Um modelo que
  não escreveu a questão responde sem ver o gabarito e copia o trecho que prova; o código
  confere se o trecho existe mesmo e se a resposta bate.

  A afirmação é desmembrada: "o erro de tipo isenta de pena" não passa só porque a lei trata de
  erro de tipo. Cada pedaço precisa do seu trecho no texto oficial. O que passa ainda enfrenta
  uma contestação, em que a IA tenta derrubar a resposta com as palavras da própria lei.
  """
  import Ecto.Query
  alias OneConc.AI
  alias OneConc.Confirmation.{Audit, Result}
  alias OneConc.Content.{Knowledge, Laws}
  alias OneConc.Repo

  @found 6
  @per_question 8

  def check(questions, subject, motor, opts) do
    sources = Map.new(questions, &{&1.id, sources(&1, subject, opts)})
    {ready, orphans} = Enum.split_with(questions, &(sources[&1.id] != []))

    without_source =
      for q <- orphans do
        {q,
         Result.fail(
           %Result{},
           "fonte",
           "fonte",
           "sem_fonte",
           "O acervo oficial não tem trecho sobre este ponto.",
           "Incluir no acervo a norma oficial que trata de #{q.topic_tag}."
         )}
      end

    with {:ok, answers} <- prove(ready, sources, subject, motor, opts) do
      # Questão que o conferente pulou fica sem parecer e volta na próxima rodada.
      results =
        for q <- ready, answer = answers[q.id], do: {q, judge(q, sources[q.id], answer, motor)}

      with {:ok, results} <- contest(results, sources, subject, opts),
           do: Audit.comments(without_source ++ results, subject, [sources: sources] ++ opts)
    end
  end

  # Primeiro o que a busca achou, do mais parecido ao menos; depois, o que a questão cita. Um
  # artigo longo, como o 5º da Constituição, tem vários trechos com a mesma referência.
  defp sources(question, subject, opts) do
    text = "#{question.statement} #{question.official_commentary}"
    found = Knowledge.search(subject.name, text, @found, purpose: opts[:purpose])
    rank = found |> Enum.map(& &1.id) |> Enum.with_index() |> Map.new()

    laws(
      from k in "knowledge_chunks",
        where:
          k.source_reference in ^question.source_references or
            k.id in type(^Enum.map(found, & &1.id), {:array, :binary_id})
    )
    |> Enum.sort_by(&Map.get(rank, &1.id, @found))
    |> Enum.take(@per_question)
  end

  defp laws(query) do
    Repo.all(
      from k in query,
        # O motor julga pelo texto da lei; as teses do STJ ainda não entram na conta.
        where: k.is_active and not is_nil(k.law_id) and k.law_id != "stj-temas",
        select: %{
          id: type(k.id, :binary_id),
          law_id: k.law_id,
          source_reference: k.source_reference,
          content_excerpt: k.content_excerpt
        }
    )
  end

  defp judge(question, sources, answer, motor) do
    source = is_integer(answer["source"]) && at(sources, answer["source"])
    result = Result.pass(%Result{}, "fonte")

    cond do
      not is_map(source) or blank?(answer["quote"]) ->
        Result.fail(
          result,
          "prova",
          "fonte",
          "fonte_nao_prova",
          answer["reason"],
          "Achar o dispositivo oficial que prova a resposta ou trocar a questão."
        )

      answer["ambiguous"] == true ->
        Result.fail(
          result,
          "prova",
          "enunciado",
          "ambigua",
          answer["reason"],
          "Reescrever o enunciado ou as alternativas para sobrar uma única resposta."
        )

      not Result.literal?(answer["quote"], source.content_excerpt, motor.min_quote) ->
        Result.fail(
          result,
          "trecho",
          "fonte",
          "trecho_inventado",
          answer["quote"],
          "O trecho citado não existe em #{source.source_reference}. Conferir de novo."
        )

      (gap = unproved(answer, question.question_format, sources)) != nil ->
        Result.fail(
          Result.pass(result, "trecho"),
          "prova",
          "enunciado",
          "afirmacao_sem_apoio",
          gap,
          "Ajustar este ponto ao texto de #{source.source_reference}: #{answer["quote"]}"
        )

      true ->
        result
        |> Result.pass("trecho")
        |> Result.pass("prova")
        |> Map.put(:chunk_ids, [source.id])
        |> Map.put(:evidence, [
          %{
            "reference" => source.source_reference,
            "quote" => answer["quote"],
            "sha256" => sha256(source.content_excerpt)
          }
        ])
        |> key(question, answer)
    end
  end

  # Afirmação certa exige apoio para todos os pedaços; a errada, um pedaço que a lei contrarie.
  # O trecho de cada pedaço é conferido pelo código em todas as fontes da questão.
  defp unproved(proof, format, sources) do
    false_item? = format == "true_false_penalty" and proof["answer"] == "E"
    claims = for %{"text" => _, "status" => _} = claim <- List.wrap(proof["claims"]), do: claim
    real? = fn c -> Enum.any?(sources, &Result.literal?(c["quote"], &1.content_excerpt, 4)) end
    denied = Enum.filter(claims, &(&1["status"] == "contradiz" and real?.(&1)))
    weak = Enum.reject(claims, &(&1["status"] == "sustenta" and real?.(&1)))

    cond do
      claims == [] -> "A afirmação não foi desmembrada."
      false_item? and denied != [] -> nil
      false_item? -> "Nenhum pedaço da afirmação é contrariado pela lei."
      weak == [] -> nil
      true -> Enum.map_join(weak, "; ", &"#{&1["text"]} (#{&1["why"]})")
    end
  end

  defp key(result, question, %{"answer" => given} = answer) do
    if [given] == question.correct_option_ids,
      do: Result.pass(result, "gabarito"),
      else:
        Result.fail(
          result,
          "gabarito",
          "gabarito",
          "gabarito_divergente",
          "Gabarito #{hd(question.correct_option_ids)}; a lei aponta #{given}. #{answer["reason"]}",
          "Revisão humana: gabarito nunca é trocado sozinho."
        )
  end

  defp at(sources, number) when number > 0, do: Enum.at(sources, number - 1)
  defp at(_sources, _number), do: nil

  defp blank?(text), do: not is_binary(text) or String.trim(text) == ""
  defp sha256(text), do: :crypto.hash(:sha256, text) |> Base.encode16(case: :lower)

  defp prove([], _sources, _subject, _motor, _opts), do: {:ok, %{}}

  defp prove(questions, sources, subject, motor, opts) do
    schema =
      AI.list_schema(:answers, %{
        number: :integer,
        source: :integer,
        quote: :string,
        claims:
          {:list,
           %{
             text: :string,
             quote: :string,
             status: {:enum, ~w(sustenta contradiz nao_diz)},
             why: :string
           }},
        answer: :string,
        ambiguous: :boolean,
        reason: :string
      })

    with {:ok, %{"answers" => answers}, _model} when is_list(answers) <-
           AI.json([%{text: prompt(questions, sources, subject, motor)}],
             temperature: 0.0,
             thinking: "high",
             timeout: 120_000,
             schema: schema,
             patience: 1,
             purpose: opts[:purpose],
             models: opts[:models]
           ) do
      by_number = for %{"number" => n} = a <- answers, into: %{}, do: {n, a}

      {:ok, for({q, n} <- Enum.with_index(questions, 1), into: %{}, do: {q.id, by_number[n]})}
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  # --- Contestação --------------------------------------------------------------------------

  # Só o que seria afirmado ao aluno como certo. Item Errado já traz o trecho que o contraria.
  defp contest(results, sources, subject, opts) do
    {targets, others} =
      Enum.split_with(results, fn {q, result} ->
        result.checks["gabarito"] == 1 and
          not (q.question_format == "true_false_penalty" and q.correct_option_ids == ["E"])
      end)

    with {:ok, objections} <- object(targets, sources, subject, opts) do
      contested =
        for {{q, result}, n} <- Enum.with_index(targets, 1),
            objection = objections[n],
            do: {q, defend(result, objection, q, sources[q.id])}

      {:ok, others ++ contested}
    end
  end

  defp object([], _sources, _subject, _opts), do: {:ok, %{}}

  defp object(targets, sources, subject, opts) do
    schema =
      AI.list_schema(:objections, %{
        number: :integer,
        said: :string,
        law: :string,
        why: :string,
        wrong: :boolean
      })

    with {:ok, %{"objections" => objections}, _model} when is_list(objections) <-
           AI.json([%{text: contest_prompt(targets, sources, subject)}],
             temperature: 0.0,
             thinking: "high",
             timeout: 120_000,
             schema: schema,
             patience: 1,
             purpose: opts[:purpose],
             models: opts[:models]
           ) do
      {:ok, for(%{"number" => n} = o <- objections, into: %{}, do: {n, o})}
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  # A objeção só vale se as duas citações existirem: a da questão e a da lei.
  defp defend(result, %{"wrong" => true, "said" => said, "law" => law} = objection, q, sources) do
    text = "#{q.statement} \n #{correct_text(q)}"

    if Result.clash?(said, text, law, Enum.map(sources, & &1.content_excerpt)),
      do:
        Result.fail(
          result,
          "prova",
          "enunciado",
          "contradiz_a_lei",
          "A questão diz \"#{said}\"; a lei diz \"#{law}\". #{objection["why"]}",
          "Trocar \"#{said}\" pelo que a lei diz: #{law}"
        ),
      else: result
  end

  defp defend(result, _objection, _question, _sources), do: result

  defp correct_text(%{correct_option_ids: [id], options: options}),
    do: Enum.find_value(options, &if(&1["id"] == id, do: &1["text"]))

  defp contest_prompt(targets, sources, subject) do
    items =
      targets
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {{q, _result}, n} ->
        """
        ===== AFIRMAÇÃO #{n}
        #{q.statement}
        Tida como certa: #{correct_text(q)}
        LEI:
        #{Enum.map_join(sources[q.id], "\n", &"#{&1.source_reference}: #{&1.content_excerpt}")}
        """
      end)

    """
    CONTESTAÇÃO de "#{subject.name}". Você é o advogado do contra: um candidato vai recorrer de
    cada afirmação abaixo, tida como certa. Procure o ponto em que ela diz algo DIFERENTE da lei:
    outra consequência jurídica, outro sujeito, prazo, número, pena, condição ou exceção.
    - Confira primeiro a consequência: "exclui o dolo" e "isenta de pena" são coisas diferentes e
      ficam em dispositivos diferentes. Cuidado com o efeito de um parágrafo aplicado ao caput.
    - "said": cópia exata das palavras da afirmação que destoam. "law": cópia exata das palavras
      do dispositivo que trata DAQUELE caso. "why": a diferença, em uma frase.
    - Omitir não é contradizer: calar sobre a multa ou citar só "ilegalidade" onde a lei diz
      "ilegalidade ou abuso de poder" é "wrong" false, salvo se a afirmação disser "só" ou "apenas".
    - "wrong": true só se a diferença mudar o sentido. Paráfrase fiel, resumo ou detalhe omitido
      que não muda a resposta é false, com "said" e "law" vazios.
    - Se a questão pede a opção incorreta ou a exceção, a tida como certa deve mesmo destoar da
      lei: "wrong" é false.

    #{items}
    """
  end

  defp prompt(questions, sources, subject, motor) do
    items =
      questions
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {q, n} ->
        """
        ===== QUESTÃO #{n}
        #{q.statement}
        #{Enum.map_join(q.options, "\n", &"#{&1["id"]}) #{&1["text"]}")}
        FONTES DA QUESTÃO #{n}:
        #{sources[q.id] |> Enum.with_index(1) |> Enum.map_join("\n", fn {s, i} -> "[#{i}] #{s.source_reference}: #{s.content_excerpt}" end)}
        """
      end)

    """
    MOTOR DE CONFIRMAÇÃO de "#{subject.name}". Para cada questão, diga qual alternativa é PROVADA
    pelas fontes dela, que são o texto oficial em vigor. Não use a sua memória para provar.
    - "answer": letra da resposta certa (em Certo ou Errado, C ou E).
    - "source": número da fonte que prova. "quote": cópia EXATA, letra por letra, do menor trecho
      dessa fonte que prova a resposta. Para afirmação errada, copie o trecho que a contraria.
    - Se nenhuma fonte prova, use "source" 0 e "quote" vazio e diga em "reason" o que faltou.
      Tratar do mesmo assunto não é provar.
    - "claims": DESMEMBRE em pedaços a alternativa que você escolheu (em Certo ou Errado, a própria
      afirmação), um por condição, sujeito, prazo, número, exceção e, sobretudo, CONSEQUÊNCIA
      jurídica. Compare cada um com as fontes, palavra por palavra: "sustenta", "contradiz" ou
      "nao_diz". Em "quote", cópia EXATA das palavras de uma das fontes que sustentam ou
      contradizem aquele pedaço; sem elas, o pedaço é "nao_diz". Termos técnicos diferentes não se equivalem: excluir o dolo não é isentar de
      pena, revogar não é anular, detenção não é reclusão, prescrição não é decadência. Em "why",
      explique em poucas palavras.
    - Em Certo ou Errado, um só pedaço "contradiz" já torna a afirmação Errada (E).
    - "ambiguous": true só se as fontes provam mais de uma resposta. Falta de fonte não é isso.
    - "reason": uma frase curta.
    #{Enum.map_join(motor.rules, "\n", &"- #{&1}")}

    #{items}
    """
  end

  @doc "Artigos citados no texto que não existem na lei em vigor do acervo."
  def missing_articles(text) do
    for sentence <- String.split(text, ~r/(?<=[.;!?])\s+(?=[A-ZÀ-Ú])/u),
        # Com duas leis na frase, não dá para saber de quem é o artigo.
        [law] <- [Enum.filter(Laws.all(), &(sentence =~ &1.alias))],
        {law_id, numbers} <- List.wrap(Laws.cited(sentence)),
        law_id == law.id,
        number <- numbers,
        not article?(law_id, number),
        uniq: true,
        do: "art. #{number} de #{law.name}"
  end

  defp article?(law_id, number) do
    pattern =
      if number >= 1000,
        do:
          "#{div(number, 1000)}\\.?#{number |> rem(1000) |> to_string() |> String.pad_leading(3, "0")}",
        else: to_string(number)

    not Repo.exists?(from k in "knowledge_chunks", where: k.law_id == ^law_id and k.is_active) or
      Repo.exists?(
        from k in "knowledge_chunks",
          where: k.law_id == ^law_id and k.is_active,
          where: fragment("? ~* ?", k.content_excerpt, ^"(^|\\n)Art\\.? *#{pattern}(?![0-9])")
      )
  end
end
