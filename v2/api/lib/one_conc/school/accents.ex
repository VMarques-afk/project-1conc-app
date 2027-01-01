defmodule OneConc.School.Accents do
  @moduledoc """
  Devolve os acentos a um texto que a IA escreveu sem eles. A correção de cada frase só vale se,
  sem os acentos, ela for idêntica à original: o revisor não consegue mudar o conteúdo.
  """
  alias OneConc.AI
  alias OneConc.School.Lesson

  # Códigos internos ("medico", "linha_do_tempo"), que não são texto para o aluno.
  @codes ~w(type icon)
  @batch 50

  def restore(raw, purpose) do
    if Lesson.unaccented_part?(raw) or raw |> Jason.encode!() |> Lesson.unaccented?() do
      fixed =
        raw
        |> texts()
        |> Enum.uniq()
        |> Enum.chunk_every(@batch)
        |> Task.async_stream(&fix(&1, purpose), timeout: :infinity, max_concurrency: 3)
        |> Enum.reduce(%{}, fn {:ok, map}, all -> Map.merge(all, map) end)

      replace(raw, fixed)
    else
      raw
    end
  end

  defp texts(map) when is_map(map),
    do: Enum.flat_map(map, fn {key, value} -> if key in @codes, do: [], else: texts(value) end)

  defp texts(list) when is_list(list), do: Enum.flat_map(list, &texts/1)
  defp texts(text) when is_binary(text), do: if(text =~ ~r/\p{L}/u, do: [text], else: [])
  defp texts(_other), do: []

  defp replace(map, fixed) when is_map(map) do
    Map.new(map, fn {key, value} ->
      {key, if(key in @codes, do: value, else: replace(value, fixed))}
    end)
  end

  defp replace(list, fixed) when is_list(list), do: Enum.map(list, &replace(&1, fixed))
  defp replace(text, fixed) when is_binary(text), do: Map.get(fixed, text, text)
  defp replace(other, _fixed), do: other

  defp fix(batch, purpose) do
    numbered = batch |> Enum.with_index(1) |> Map.new(fn {text, n} -> {n, text} end)

    case AI.json([%{text: prompt(numbered)}],
           temperature: 0.0,
           schema: AI.list_schema("items", %{n: :integer, text: :string}),
           timeout: 90_000,
           patience: 1,
           purpose: purpose,
           models: Application.fetch_env!(:one_conc, :ai_verifier_models)
         ) do
      {:ok, %{"items" => items}, _model} when is_list(items) ->
        for %{"n" => n, "text" => text} <- items,
            original = numbered[n],
            is_binary(text) and plain(text) == plain(original),
            into: %{},
            do: {original, text}

      # Sem a correção, a conferência de ortografia recusa o texto.
      _failed ->
        %{}
    end
  end

  defp plain(text) do
    text
    |> String.normalize(:nfd)
    |> String.replace(~r/\p{Mn}/u, "")
    |> String.replace(~r/\s+/u, " ")
    |> String.trim()
  end

  defp prompt(numbered) do
    """
    REVISÃO DE ACENTOS. Os textos abaixo, em português do Brasil, perderam acentos e cedilhas.
    Devolva cada um com o mesmo "n" e com os acentos e cedilhas corretos (não, são, está, você,
    investigação, jurídico). NÃO troque, acrescente nem retire nenhuma palavra, letra, pontuação
    ou quebra de linha: só os acentos mudam.

    #{Jason.encode!(for {n, text} <- Enum.sort(numbered), do: %{n: n, text: text})}
    """
  end
end
