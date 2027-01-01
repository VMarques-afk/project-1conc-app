defmodule OneConc.School.Review do
  @moduledoc """
  Última leitura do capítulo, por um modelo mais forte que o da conferência. Ao contrário dela,
  esta vê o gabarito, compara-o com o que a própria página ensina e corrige a escrita. Medido em
  01/2027 com erros plantados: achou os 9 gabaritos trocados e as 4 afirmações falsas.
  """
  import Ecto.Query
  require Logger
  alias OneConc.AI
  alias OneConc.Content.Overruled
  alias OneConc.Repo
  alias OneConc.School.{Lesson, Progress, Writer}

  # Muda quando a revisão fica mais exigente; capítulos com número menor voltam à fila.
  @version 1
  # Correção de escrita é pontual: acima disto, seria reescrever sem conferência.
  @max_fix 200
  # Com mais erros que isto, o capítulo é reescrito, e não remendado.
  @max_errors 3

  @doc "Devolve o capítulo sem as perguntas erradas e com a escrita corrigida, ou a recusa."
  def check(title, content, writer, purpose) do
    case overruled(title, content) do
      nil ->
        review(title, content, reviewers(writer), purpose)

      note ->
        Logger.info("Capítulo ensina regra derrubada pelo STF")
        {:error, {:wrong, [note]}}
    end
  end

  # Uma frase errada não condena o capítulo: o revisor a corrige, e outro modelo lê tudo de novo.
  defp review(title, content, models, purpose) do
    with {:ok, report} <- ask(title, content, models, purpose) do
      case {report.errors, patch(content, report.errors)} do
        {[], _same} ->
          judge(content, report)

        {errors, {:ok, patched}} ->
          Logger.info("Trechos corrigidos na revisão: #{describe(errors)}")

          with {:ok, again} <- ask(title, patched, Enum.reverse(models), purpose),
               do: judge(patched, again)

        {_errors, :error} ->
          judge(content, report)
      end
    end
  end

  # Nunca o modelo que escreveu.
  defp reviewers(writer),
    do: Application.fetch_env!(:one_conc, :ai_reviewer_models) -- List.wrap(writer)

  defp patch(content, errors) when length(errors) <= @max_errors do
    Enum.reduce_while(errors, {:ok, content}, fn error, {:ok, content} ->
      with %{"excerpt" => wrong, "fixed" => right} <- error,
           {wrong, right} = {unlabel(wrong), unlabel(right)},
           true <- String.length(wrong) >= 10 and String.trim(right) != "",
           true <- String.length(right) <= 2 * String.length(wrong) + 200,
           patched when patched != content <- fix(content, [{wrong, right}]) do
        {:cont, {:ok, patched}}
      else
        _not_fixable -> {:halt, :error}
      end
    end)
  end

  defp patch(_content, _too_many), do: :error

  # O revisor às vezes copia junto o rótulo que só existe no pedido, e não no capítulo.
  @labels ~r/\A\s*(Exemplo|Guarde|Pegadinha|Para ir mais fundo|Reforço|Conclusão|Questão resolvida|Resumo):\s*/iu
  defp unlabel(text), do: text |> String.replace(@labels, "") |> String.trim()

  defp describe(errors),
    do: Enum.map_join(errors, " | ", &"\"#{&1["excerpt"]}\": #{&1["reason"]}")

  @doc "Capítulos em uso que ainda não passaram por esta revisão."
  def pending do
    Repo.all(
      from l in Lesson,
        where:
          l.is_active and fragment("coalesce((?->>'reviewed')::int, 0)", l.content) < @version,
        order_by: l.inserted_at
    )
  end

  @doc """
  Revisa um capítulo que já está no ar. O reprovado sai do ar, e o corrigido entra como linha
  nova: a versão anterior continua guardada.
  """
  def recheck(lesson) do
    case check(lesson.title, lesson.content, lesson.source_model, "revisao") do
      {:ok, content} ->
        replace(lesson, content)
        if Map.delete(content, "reviewed") == lesson.content, do: :intact, else: :fixed

      {:error, {:wrong, problems}} ->
        retire(lesson)
        {:retired, problems}

      {:error, :lesson_rejected} ->
        retire(lesson)
        {:retired, ["perguntas certas insuficientes"]}

      error ->
        error
    end
  end

  defp retire(lesson),
    do: Repo.update_all(from(l in Lesson, where: l.id == ^lesson.id), set: [is_active: false])

  defp replace(lesson, content) do
    Repo.transaction(fn ->
      retire(lesson)

      new =
        lesson
        |> Map.take(
          ~w(subject_id topic depth level title source_references chunk_ids source_model)a
        )
        |> Map.put(:content, content)

      new = Repo.insert!(struct(Lesson, new))

      # Com as mesmas perguntas, o que o aluno já respondeu continua valendo.
      if ids(content) == ids(lesson.content),
        do:
          Repo.update_all(from(p in Progress, where: p.lesson_id == ^lesson.id),
            set: [lesson_id: new.id]
          )
    end)
  end

  defp ids(content), do: content |> Writer.tasks() |> Enum.map(&elem(&1, 0))

  defp overruled(title, content) do
    Enum.find_value(content["blocks"], fn block ->
      [title, block["title"] | texts(block)] |> Enum.join("\n") |> Overruled.violation()
    end) ||
      Enum.find_value(
        content["challenge"],
        &(&1 |> texts() |> Enum.join("\n") |> Overruled.violation())
      )
  end

  defp texts(map) when is_map(map), do: map |> Map.values() |> Enum.flat_map(&texts/1)
  defp texts(list) when is_list(list), do: Enum.flat_map(list, &texts/1)
  defp texts(text) when is_binary(text), do: [text]
  defp texts(_other), do: []

  defp ask(title, content, models, purpose) do
    tasks = Writer.tasks(content)

    schema =
      AI.schema(%{
        tasks: {:list, %{id: :string, ok: :boolean, reason: :string}},
        errors: {:list, %{page: :integer, excerpt: :string, fixed: :string, reason: :string}},
        writing: {:list, %{wrong: :string, right: :string}}
      })

    case AI.json([%{text: prompt(title, content, tasks)}],
           temperature: 0.0,
           schema: schema,
           thinking: "medium",
           timeout: 150_000,
           patience: 2,
           purpose: purpose,
           models: models
         ) do
      {:ok, %{"tasks" => verdicts, "errors" => errors, "writing" => writing}, _model}
      when is_list(verdicts) and is_list(errors) and is_list(writing) ->
        good = for %{"id" => id, "ok" => true} <- verdicts, into: MapSet.new(), do: id
        {:ok, %{good: good, verdicts: verdicts, errors: errors, writing: writing}}

      {:ok, _unexpected, _model} ->
        {:error, :invalid_ai_response}

      error ->
        error
    end
  end

  defp judge(_content, %{errors: [_ | _] = errors}) do
    problems = for e <- errors, do: "\"#{e["excerpt"]}\": #{e["reason"]}"
    Logger.info("Capítulo reprovado na revisão: #{Enum.join(problems, " | ")}")
    {:error, {:wrong, Enum.take(problems, 6)}}
  end

  defp judge(content, report) do
    for %{"id" => id, "ok" => false, "reason" => reason} <- report.verdicts,
        do: Logger.info("Pergunta #{id} retirada na revisão: #{reason}")

    with {:ok, content} <- Writer.keep(content, report.good) do
      fixes =
        for %{"wrong" => wrong, "right" => right} <- report.writing,
            String.trim(wrong) != "" and wrong != right and String.length(wrong) <= @max_fix and
              String.length(right) <= @max_fix + 20,
            do: {wrong, right}

      {:ok, content |> fix(fixes) |> Map.put("reviewed", @version)}
    end
  end

  # Só o texto que o aluno lê; tipos e ícones são códigos internos.
  defp fix(content, []), do: content

  defp fix(map, fixes) when is_map(map),
    do:
      Map.new(map, fn {key, value} ->
        {key, if(key in ~w(type icon), do: value, else: fix(value, fixes))}
      end)

  defp fix(list, fixes) when is_list(list), do: Enum.map(list, &fix(&1, fixes))

  defp fix(text, fixes) when is_binary(text) do
    Enum.reduce(fixes, text, fn {wrong, right}, text ->
      # Palavra inteira: corrigir "circulo" não pode mexer em "semicirculo".
      Regex.replace(~r/(?<!\p{L})#{Regex.escape(wrong)}(?!\p{L})/u, text, fn _ -> right end)
    end)
  end

  defp fix(other, _fixes), do: other

  defp prompt(title, content, tasks) do
    items =
      Enum.map_join(tasks, "\n\n", fn {id, task} ->
        options =
          task["options"]
          |> Enum.with_index(1)
          |> Enum.map_join("\n", fn {o, n} -> "#{n}) #{o}" end)

        marked = Enum.map_join(task["answer"], " > ", &Enum.at(task["options"], &1 - 1))

        "PERGUNTA #{id} (#{task["type"]}): #{task["prompt"]}\n#{options}\n" <>
          "GABARITO: #{marked}\nEXPLICAÇÃO DO GABARITO: #{task["explanation"]}"
      end)

    """
    Você é o revisor final de um livro para concursos públicos no Brasil. Um aluno iniciante vai
    acreditar em tudo o que ler. Encontre o que o faria aprender ou responder errado.

    1. "tasks": TODAS as perguntas, pelo id. Resolva cada uma olhando opção por opção e só depois
       compare com o GABARITO. "ok" é false se o gabarito está errado, se outra opção também está
       certa, se o gabarito contradiz a EXPLICAÇÃO ou o texto da página, ou se a pergunta não
       faz sentido. Em "reason", diga o motivo em uma frase (vazio se "ok" é true).
    2. "errors": afirmações FALSAS do texto: regra errada ou que não vale mais (inclusive a que o
       STF derrubou), lei, artigo, prazo ou decisão que não existe, conta errada ou página que se
       contradiz. Copie a frase exatamente em "excerpt", reescreva-a em
       "fixed" com a menor mudança que a torne verdadeira e diga o motivo em "reason". Simplificação
       didática, estilo e omissão de detalhe NÃO são erro. Só liste o que tem certeza de que é
       falso. Lista vazia se não houver.
    3. "writing": defeitos de escrita: palavra sem sentido ou trocada por outra parecida, palavras
       grudadas, falta de acento, erro de digitação ou de concordância. "wrong" é o trecho
       copiado exatamente, com até 20 palavras; "right", o mesmo trecho corrigido, sem mudar o
       conteúdo. Não sugira melhorias de estilo. Lista vazia se não houver.

    CAPÍTULO: #{title}

    #{Writer.pages_text(content)}

    RESUMO: #{Enum.join(List.wrap(content["summary"]), " ")}

    #{items}
    """
  end
end
