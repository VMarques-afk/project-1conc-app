defmodule OneConc.Confirmation.Logic do
  @moduledoc """
  Motor de Raciocínio Lógico. A IA só traduz o enunciado para fórmulas ou contas, sem ver o
  gabarito; quem resolve é o código, com tabela-verdade ou aritmética exata. O que ainda não
  sabe traduzir fica bloqueado como "fora do alcance", para mostrar o que falta ensinar a ele.
  """
  alias OneConc.AI
  alias OneConc.Confirmation.{Arithmetic, Audit, Formula, Result}

  @kinds ~w(equivalente negacao consequencia tautologia valor fora)
  @relations ~w(igual maior menor maior_ou_igual menor_ou_igual)
  # Palavras que de fato invertem o pedido. "Falsa" não entra: pode ser só uma premissa.
  @inverts ~r/exceto|incorret|errad|\bnão (é|são|equivale|corresponde|representa|decorre|se pode|pode|constitui)/iu

  def check(questions, subject, _motor, opts) do
    with {:ok, translations} <- translate(questions, opts) do
      # Questão que o conferente pulou fica sem parecer e volta na próxima rodada.
      results = for q <- questions, t = translations[q.id], do: {q, judge(q, t)}
      Audit.comments(results, subject, opts)
    end
  end

  defp judge(_question, %{"kind" => "fora"} = t), do: unsupported(t["reason"])

  defp judge(question, translation) do
    translation = complete(translation, question)
    result = Result.pass(%Result{}, "fonte")
    text = Enum.join([question.statement | Enum.map(question.options, & &1["text"])], " \n ")
    quotes = for q <- List.wrap(translation["quotes"]), is_binary(q), do: q

    invented =
      Enum.reject(quotes, &Result.literal?(&1, text, 1)) ++ swapped(translation, question)

    if quotes == [] or invented != [] do
      Result.fail(
        result,
        "trecho",
        "enunciado",
        "trecho_inventado",
        "A tradução usou dado que não está na questão: #{Enum.join(invented, "; ")}",
        "Traduzir de novo, só com o que o enunciado diz."
      )
    else
      result = Result.pass(result, "trecho")

      case solve_all(asks(translation, question), question) do
        {:ok, answer} ->
          result
          |> Result.pass("prova")
          |> Map.put(:evidence, [
            %{
              "reference" => "Cálculo do código (#{translation["kind"]})",
              "quote" => "#{translation["base"]} | #{shown(translation["options"])}"
            }
          ])
          |> key(question, answer)

        {:error, reason} ->
          Result.fail(
            result,
            "prova",
            "enunciado",
            "calculo_nao_fecha",
            "#{reason} Tradução: #{translation["base"]} | #{shown(translation["options"])}",
            "Conferir se há uma única resposta ou melhorar a tradução."
          )
      end
    end
  end

  # "Nada se pode concluir" não tem fórmula, e a IA costuma pular essa opção.
  defp complete(translation, question) do
    options = for %{"id" => _, "value" => _} = o <- List.wrap(translation["options"]), do: o
    given = Enum.map(options, & &1["id"])

    nothing =
      for %{"id" => id, "text" => text} <- question.options,
          question.question_format != "true_false_penalty",
          id not in given,
          text =~ ~r/nada se pode|nada pode ser|não (é possível|se pode) (concluir|afirmar)/iu,
          do: %{"id" => id, "value" => "NADA"}

    Map.put(translation, "options", options ++ nothing)
  end

  # Em Certo ou Errado, a IA pode trocar o número da afirmação pelo que ela mesma calculou.
  defp swapped(
         %{"kind" => "valor", "options" => options},
         %{question_format: "true_false_penalty"} = q
       ) do
    digits = String.replace(q.statement, ~r/(?<=\d)[.\s](?=\d{3})/u, "")
    for %{"value" => v} <- options, v =~ ~r/^\d+$/, not String.contains?(digits, v), do: v
  end

  defp swapped(_translation, _question), do: []

  # Alternativa sem tradução poderia ser a certa: sem todas, não há conta.
  defp solve_all(translation, %{question_format: format} = question) do
    missing =
      Enum.map(question.options, & &1["id"]) -- Enum.map(translation["options"], & &1["id"])

    if format != "true_false_penalty" and missing != [],
      do: {:error, "Faltou traduzir: #{Enum.join(missing, ", ")}."},
      else: solve(translation, format)
  end

  # A IA às vezes inverte o pedido só porque achou a afirmação errada, e a conta sai trocada.
  # A inversão só vale com a palavra que a faz, copiada do enunciado.
  defp asks(translation, question) do
    word = to_string(translation["inverts"])

    Map.put(
      translation,
      "asserts",
      not (word =~ @inverts and Result.literal?(word, question.statement, 1))
    )
  end

  defp unsupported(reason),
    do:
      Result.fail(
        %Result{},
        "fonte",
        "regra",
        "fora_do_alcance",
        reason,
        "Ensinar este tipo de questão ao motor de Raciocínio Lógico."
      )

  defp key(result, question, answer) do
    if [answer] == question.correct_option_ids,
      do: Result.pass(result, "gabarito"),
      else:
        Result.fail(
          result,
          "gabarito",
          "gabarito",
          "gabarito_divergente",
          "Gabarito #{hd(question.correct_option_ids)}; o cálculo aponta #{answer}.",
          "Revisão humana: gabarito nunca é trocado sozinho."
        )
  end

  defp shown(options),
    do: for(%{"id" => id, "value" => v} <- List.wrap(options), into: "", do: "#{id}) #{v}; ")

  @doc """
  Resolve a questão traduzida. Em Certo ou Errado, há uma opção só: a afirmação a julgar.
  """
  def solve(%{"kind" => kind, "base" => base, "options" => options} = translation, format)
      when kind in @kinds and is_list(options) do
    asserts = translation["asserts"] != false

    with {:ok, truths} <- truths(kind, base, options, translation["relation"]) do
      wanted = for {id, truth} <- truths, truth == asserts, do: id

      case {format, wanted, truths} do
        {"true_false_penalty", [_], [_]} -> {:ok, "C"}
        {"true_false_penalty", [], [_]} -> {:ok, "E"}
        {"true_false_penalty", _wanted, _truths} -> {:error, "Tradução com mais de um item."}
        {_choice, [answer], [_, _ | _]} -> {:ok, answer}
        {_choice, found, _truths} -> {:error, "#{length(found)} alternativas passam no cálculo."}
      end
    end
  end

  def solve(_translation, _format), do: {:error, "Tradução incompleta."}

  defp truths("valor", base, options, relation) when relation in @relations do
    with {:ok, value} <- Arithmetic.eval(base) do
      each(options, fn text ->
        with {:ok, other} <- Arithmetic.eval(text),
             do: {:ok, related?(relation, Arithmetic.compare(value, other))}
      end)
    else
      :error -> {:error, "Conta que o código não entende: #{base}"}
    end
  end

  defp truths("valor", _base, _options, _relation), do: {:error, "Comparação desconhecida."}

  defp truths(kind, base, options, _relation) do
    parsed =
      for %{"id" => id, "value" => text} <- options,
          do: {id, if(nothing?(text), do: :nothing, else: Formula.parse(text))}

    base = if kind == "tautologia", do: Formula.parse("p | ~p"), else: Formula.parse(base)
    trees = for {_id, {:ok, tree}} <- parsed, do: tree

    with {:ok, base} <- base,
         false <- Enum.any?(parsed, &match?({_id, :error}, &1)),
         {:ok, worlds} <- Formula.worlds([base | trees]),
         true <- Enum.any?(worlds, &Formula.holds?(base, &1)) do
      truths =
        for {id, {:ok, tree}} <- parsed, do: {id, relation?(kind, base, tree, worlds)}

      # "Nada se pode concluir" é a certa quando nenhuma outra opção decorre das premissas.
      nothing = Enum.all?(truths, fn {_id, truth} -> not truth end)
      {:ok, truths ++ for({id, :nothing} <- parsed, do: {id, nothing})}
    else
      :error -> {:error, "Fórmula que o código não entende."}
      true -> {:error, "Fórmula que o código não entende."}
      false -> {:error, "As premissas se contradizem."}
    end
  end

  defp nothing?(text), do: text |> String.trim() |> String.upcase() |> String.starts_with?("NADA")

  defp relation?("equivalente", a, b, worlds),
    do: Enum.all?(worlds, &(Formula.holds?(a, &1) == Formula.holds?(b, &1)))

  defp relation?("negacao", a, b, worlds),
    do: Enum.all?(worlds, &(Formula.holds?(a, &1) != Formula.holds?(b, &1)))

  # Consequência e tautologia: verdadeira em todo mundo em que a base é verdadeira.
  defp relation?(_kind, a, b, worlds),
    do: Enum.all?(worlds, &(not Formula.holds?(a, &1) or Formula.holds?(b, &1)))

  defp related?("igual", order), do: order == :eq
  defp related?("maior", order), do: order == :gt
  defp related?("menor", order), do: order == :lt
  defp related?("maior_ou_igual", order), do: order != :lt
  defp related?("menor_ou_igual", order), do: order != :gt

  defp each(options, fun) do
    Enum.reduce_while(options, {:ok, []}, fn %{"id" => id, "value" => text}, {:ok, found} ->
      case fun.(text) do
        {:ok, truth} -> {:cont, {:ok, found ++ [{id, truth}]}}
        :error -> {:halt, {:error, "Conta que o código não entende: #{text}"}}
      end
    end)
  end

  # --- Tradução -----------------------------------------------------------------------------

  defp translate(questions, opts) do
    schema =
      AI.list_schema(:items, %{
        number: :integer,
        kind: {:enum, @kinds},
        base: :string,
        relation: {:enum, ["nenhuma" | @relations]},
        inverts: :string,
        options: {:list, %{id: :string, value: :string}},
        quotes: {:list, :string},
        reason: :string
      })

    with {:ok, %{"items" => items}, _model} when is_list(items) <-
           AI.json([%{text: prompt(questions)}],
             temperature: 0.0,
             thinking: "high",
             timeout: 120_000,
             schema: schema,
             patience: 1,
             purpose: opts[:purpose],
             models: opts[:models]
           ) do
      by_number = for %{"number" => n} = item <- items, into: %{}, do: {n, item}
      {:ok, for({q, n} <- Enum.with_index(questions, 1), into: %{}, do: {q.id, by_number[n]})}
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  defp prompt(questions) do
    items =
      questions
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {q, n} ->
        options =
          if q.question_format == "true_false_penalty",
            do: "(julgar Certo ou Errado)",
            else: Enum.map_join(q.options, "\n", &"#{&1["id"]}) #{&1["text"]}")

        "===== QUESTÃO #{n}\n#{q.statement}\n#{options}"
      end)

    """
    MOTOR DE CONFIRMAÇÃO de Raciocínio Lógico. NÃO resolva: só TRADUZA cada questão para que um
    programa a resolva. Traduza fielmente, mesmo que a afirmação pareça errada.

    "kind":
    - "equivalente": qual opção equivale a "base". "negacao": qual opção é a negação de "base".
    - "consequencia": o que se conclui de "base" (todas as premissas ligadas por &).
    - "tautologia": a afirmação é sempre verdadeira ("base" vazia).
    - "valor": conta. "base" é a expressão que resolve o enunciado; "options", os valores.
    - "fora": definição teórica ou o que não couber nos tipos acima. Explique em "reason".

    Fórmulas: proposições p, q, r...; ~ (não), & (e), | (ou), ^ (ou exclusivo), -> , <->.
    Use a MESMA letra para a mesma proposição no enunciado e nas opções; a frase negada é ~p.
    "Todo A é B": all(A -> B). "Algum A é B": some(A & B). "Nenhum A é B": all(A -> ~B). Dentro
    de all e some, só letras maiúsculas.
    "x é falsa", como premissa, é ~(x). "Se x é falsa, conclui-se que y" é "consequencia", com
    base ~(x) e opção y; "y é falsa" é ~(y).
    Contas: + - * / ^ ! e parênteses, C(n,k) combinação, A(n,k) arranjo. Decimais com ponto;
    porcentagem como 5/100. Escreva a conta com os números do enunciado, sem calcular.

    "options": uma por alternativa, com "id" e "value" (fórmula ou conta). Opção do tipo "nada se
    pode concluir" vale NADA. Em Certo ou Errado, uma só, com "id" "C" e a afirmação a julgar,
    com o número que ela traz, mesmo errado: nunca o número que você calculou.
    "relation": só em "valor": base igual, maior, menor... que a opção. Nos demais, "nenhuma".
    "inverts": vazio, quase sempre. Só preencha se a questão pede a opção que NÃO atende ou se o
    item diz que a relação NÃO vale: copie a palavra que inverte ("exceto", "incorreta", "não
    equivale"). Achar que a afirmação está errada NÃO é motivo: quem julga é o programa.
    "quotes": cópias exatas dos pedaços do enunciado usados: a frase de cada letra ou cada dado.

    Exemplo: 'A negação de "Chove ou venta" é "Não chove e não venta"' (Certo ou Errado) vira
    kind "negacao", base "p | q", options [{"id":"C","value":"~p & ~q"}], inverts "",
    quotes ["Chove", "venta"].

    #{items}
    """
  end
end
