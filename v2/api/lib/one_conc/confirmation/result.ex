defmodule OneConc.Confirmation.Result do
  @moduledoc """
  A conta do motor. Cada checagem vale 1 ou 0, e o conteúdo só é liberado se o produto de todas
  for 1: um único zero bloqueia, e checagem que não pôde ser feita conta como zero.

  Cada erro já sai desmembrado: a parte errada, o tipo, o que houve e o que falta para corrigir.
  """
  @checks ~w(fonte trecho prova gabarito comentario)

  defstruct checks: Map.new(@checks, &{&1, nil}), evidence: [], chunk_ids: [], errors: []

  def pass(result, check) when check in @checks, do: put_in(result.checks[check], 1)

  def fail(result, check, part, type, detail, needed) when check in @checks do
    error = %{
      "check" => check,
      "part" => part,
      "type" => type,
      "detail" => String.slice(to_string(detail), 0, 500),
      "needed" => String.slice(to_string(needed), 0, 1500)
    }

    %{put_in(result.checks[check], 0) | errors: result.errors ++ [error]}
  end

  def released?(%{checks: checks}),
    do: checks |> Map.values() |> Enum.map(&(&1 || 0)) |> Enum.product() == 1

  @doc "Texto igual, sem ligar para maiúsculas, espaços e tipo de aspas."
  def normalize(text) do
    text
    |> String.normalize(:nfc)
    |> String.downcase()
    |> String.replace(~r/[“”"'‘’`´]/u, "")
    |> String.replace(~r/[–—]/u, "-")
    |> String.replace(~r/\s+/u, " ")
    |> String.trim()
  end

  @doc "A citação existe, palavra por palavra, no texto? Aceita cortes marcados com reticências."
  def literal?(quote, text, min) when is_binary(quote) do
    parts =
      quote
      |> String.split(~r/\[?\(?(?:\.\.\.|…)\)?\]?/u)
      |> Enum.map(&normalize/1)
      |> Enum.reject(&(&1 == ""))

    text = normalize(text)

    parts != [] and parts |> Enum.map(&String.length/1) |> Enum.sum() >= min and
      Enum.all?(parts, &String.contains?(text, &1))
  end

  def literal?(_quote, _text, _min), do: false

  @doc """
  A crítica é real? As duas citações precisam existir, e a da lei não pode conter a outra: aí a
  frase só foi mais curta que a lei, e omitir não é contradizer.
  """
  def clash?(said, said_in, law, law_in) do
    literal?(said, said_in, 4) and Enum.any?(law_in, &literal?(law, &1, 4)) and
      not literal?(said, law, 1)
  end
end
