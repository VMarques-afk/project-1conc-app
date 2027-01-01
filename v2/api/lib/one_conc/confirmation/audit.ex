defmodule OneConc.Confirmation.Audit do
  @moduledoc """
  Última checagem: o comentário combina com o gabarito e com a prova já encontrada? Só roda para
  o que passou nas anteriores. Quando acha erro, sugere o texto corrigido, sem gravá-lo.
  """
  alias OneConc.AI
  alias OneConc.Confirmation.{Commentary, Law, Result}

  def comments(results, subject, opts) do
    results = Enum.map(results, fn {q, result} -> {q, by_code(q, result)} end)
    {waiting, done} = Enum.split_with(results, fn {q, result} -> waiting?(q, result) end)

    with {:ok, audited} <- by_ai(waiting, subject, opts), do: {:ok, done ++ audited}
  end

  # Sem as outras provas, o comentário não chega a ser examinado.
  defp by_code(question, %{checks: checks} = result) do
    text = question.official_commentary
    proved? = Enum.all?(~w(fonte trecho prova gabarito), &(checks[&1] == 1))

    cond do
      not proved? ->
        result

      text in [nil, ""] ->
        Result.pass(result, "comentario")

      question.question_format != "true_false_penalty" and
          Commentary.contradicts?(text, hd(question.correct_option_ids)) ->
        Result.fail(
          result,
          "comentario",
          "comentario",
          "letra_trocada",
          "O comentário aponta outra alternativa.",
          "Trocar a letra pela do gabarito."
        )

      (missing = Law.missing_articles(text)) != [] ->
        Result.fail(
          result,
          "comentario",
          "comentario",
          "artigo_inexistente",
          "Não existe na lei em vigor: #{Enum.join(missing, "; ")}.",
          "Tirar a citação ou trocá-la pelo artigo certo."
        )

      true ->
        result
    end
  end

  defp waiting?(_question, %{checks: checks}),
    do: checks["gabarito"] == 1 and checks["comentario"] == nil

  defp by_ai([], _subject, _opts), do: {:ok, []}

  defp by_ai(waiting, subject, opts) do
    sources =
      Map.new(opts[:sources] || %{}, fn {id, list} ->
        {id, Enum.map(list, & &1.content_excerpt)}
      end)

    schema =
      AI.list_schema(:comments, %{
        number: :integer,
        ok: :boolean,
        problem: :string,
        kind: {:enum, ~w(nenhum resposta lei duvida)},
        said: :string,
        law: :string,
        corrected: :string
      })

    with {:ok, %{"comments" => answers}, _model} when is_list(answers) <-
           AI.json([%{text: prompt(waiting, subject, sources)}],
             temperature: 0.0,
             thinking: "high",
             timeout: 120_000,
             schema: schema,
             patience: 1,
             purpose: opts[:purpose],
             models: opts[:models]
           ) do
      by_number = for %{"number" => n} = a <- answers, into: %{}, do: {n, a}

      {:ok,
       for {{q, result}, n} <- Enum.with_index(waiting, 1), answer = by_number[n] do
         {q, verdict(result, answer, q, sources[q.id] || [])}
       end}
    else
      {:ok, _unexpected, _model} -> {:error, :invalid_ai_response}
      error -> error
    end
  end

  defp verdict(result, %{"ok" => true}, _question, _laws), do: Result.pass(result, "comentario")

  # O auditor também inventa: crítica baseada na lei só vale com as palavras da lei.
  defp verdict(result, answer, question, laws) do
    if answer["kind"] == "lei" and laws != [] and
         not Result.clash?(answer["said"], question.official_commentary, answer["law"], laws),
       do: Result.pass(result, "comentario"),
       else:
         Result.fail(
           result,
           "comentario",
           "comentario",
           "comentario_errado",
           answer["problem"],
           answer["corrected"]
         )
  end

  defp prompt(waiting, subject, sources) do
    items =
      waiting
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {{q, result}, n} ->
        [correct] = q.correct_option_ids
        text = Enum.find_value(q.options, &if(&1["id"] == correct, do: &1["text"]))

        """
        ===== COMENTÁRIO #{n}
        Questão: #{q.statement}
        #{Enum.map_join(q.options, "\n", &"#{&1["id"]}) #{&1["text"]}")}
        Resposta certa: #{correct}) #{text}
        Prova: #{Enum.map_join(result.evidence, "\n", &"#{&1["reference"]}: #{&1["quote"]}")}
        #{if laws = sources[q.id], do: "Lei: " <> Enum.join(laws, "\n")}
        Comentário: #{q.official_commentary}
        """
      end)

    """
    AUDITORIA DE COMENTÁRIOS de "#{subject.name}". O aluno lê o comentário para aprender. A resposta
    certa e a prova já foram confirmadas.
    - "ok" é false se o comentário contradiz a resposta ou a prova, contradiz a si mesmo, ensina
      algo errado, cita norma, prazo ou decisão que não existe, ou mostra o autor em dúvida
      ("espere, vamos conferir").
    - Compare números, penas e prazos com o texto em "Lei", nunca com a sua memória.
    - "kind": "resposta" (contradiz a resposta, a prova ou a si mesmo), "lei" (diz algo diferente
      da lei) ou "duvida" (autor em dúvida). Se for "lei", copie em "said" as palavras exatas do
      comentário e em "law" as da lei que as contrariam. Se "ok", "kind" é "nenhum".
    - Comentário certo, mas curto ou incompleto, é "ok" true.
    - Se for false, "problem" diz em uma frase o que está errado, e "corrected" traz o comentário
      reescrito, curto e apoiado só na prova, sem citar letras de alternativas. Senão, deixe os
      dois vazios.

    #{items}
    """
  end
end
