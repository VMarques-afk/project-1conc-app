defmodule OneConc.Confirmation.Formula do
  @moduledoc """
  Tabela-verdade feita pelo código. Proposições são minúsculas (`p`, `q`); operadores:
  `~ & | ^ -> <->`. "Todo A é B" é `all(A -> B)` e "Algum A é B" é `some(A & B)`, com as
  propriedades em maiúsculas: aí se testam todos os mundos possíveis, com ao menos um elemento.
  """
  @token ~r/\s*(<->|->|all(?=\()|some(?=\()|[a-z][a-z0-9]*|[A-Z][0-9]*|[~&|^()])/
  @symbols %{
    "∧" => "&",
    "∨" => "|",
    "¬" => "~",
    "→" => "->",
    "↔" => "<->",
    "⊕" => "^",
    "⊻" => "^"
  }
  @max_names 7
  @max_properties 3

  def parse(text) when is_binary(text) and byte_size(text) <= 400 do
    text = Enum.reduce(@symbols, text, fn {from, to}, acc -> String.replace(acc, from, to) end)

    with {:ok, tokens} <- tokens(text, []),
         {tree, []} <- iff(tokens),
         true <- well_scoped?(tree, :outside) do
      {:ok, tree}
    else
      _invalid -> :error
    end
  catch
    :invalid -> :error
  end

  def parse(_text), do: :error

  @doc "Todos os mundos possíveis para estas fórmulas, ou `:error` se forem grandes demais."
  def worlds(trees) do
    names = trees |> Enum.flat_map(&names(&1, :name)) |> Enum.uniq()
    properties = trees |> Enum.flat_map(&names(&1, :property)) |> Enum.uniq()

    if length(names) <= @max_names and length(properties) <= @max_properties do
      domains =
        if properties == [],
          do: [[[]]],
          else: properties |> subsets() |> subsets() |> Enum.reject(&(&1 == []))

      {:ok, for(true_names <- subsets(names), domain <- domains, do: {true_names, domain})}
    else
      :error
    end
  end

  def holds?(tree, {names, domain}), do: value(tree, names, domain, nil)

  defp value({:name, name}, names, _domain, _item), do: name in names
  defp value({:property, name}, _names, _domain, item), do: name in item
  defp value({:not, a}, n, d, i), do: not value(a, n, d, i)
  defp value({:and, a, b}, n, d, i), do: value(a, n, d, i) and value(b, n, d, i)
  defp value({:or, a, b}, n, d, i), do: value(a, n, d, i) or value(b, n, d, i)
  defp value({:xor, a, b}, n, d, i), do: value(a, n, d, i) != value(b, n, d, i)
  defp value({:imp, a, b}, n, d, i), do: not value(a, n, d, i) or value(b, n, d, i)
  defp value({:iff, a, b}, n, d, i), do: value(a, n, d, i) == value(b, n, d, i)
  defp value({:all, a}, n, d, _item), do: Enum.all?(d, &value(a, n, d, &1))
  defp value({:some, a}, n, d, _item), do: Enum.any?(d, &value(a, n, d, &1))

  defp subsets([]), do: [[]]

  defp subsets([head | tail]) do
    rest = subsets(tail)
    rest ++ Enum.map(rest, &[head | &1])
  end

  defp names({kind, name}, kind) when is_binary(name), do: [name]
  defp names({_kind, name}, _wanted) when is_binary(name), do: []
  defp names({_op, a}, wanted), do: names(a, wanted)
  defp names({_op, a, b}, wanted), do: names(a, wanted) ++ names(b, wanted)

  # Propriedade só faz sentido dentro de `all` ou `some`, e um não entra no outro.
  defp well_scoped?({:property, _name}, scope), do: scope == :inside
  defp well_scoped?({:name, _name}, _scope), do: true
  defp well_scoped?({op, a}, :outside) when op in [:all, :some], do: well_scoped?(a, :inside)
  defp well_scoped?({op, _a}, :inside) when op in [:all, :some], do: false
  defp well_scoped?({_op, a}, scope), do: well_scoped?(a, scope)
  defp well_scoped?({_op, a, b}, scope), do: well_scoped?(a, scope) and well_scoped?(b, scope)

  defp tokens(text, found) do
    case Regex.run(@token, text, return: :index) do
      [{0, size}, {start, length}] ->
        rest = binary_part(text, size, byte_size(text) - size)
        tokens(rest, [binary_part(text, start, length) | found])

      _none ->
        if String.trim(text) == "", do: {:ok, Enum.reverse(found)}, else: :error
    end
  end

  defp iff(tokens) do
    {left, rest} = imp(tokens)

    case rest do
      ["<->" | rest] ->
        {right, rest} = iff(rest)
        {{:iff, left, right}, rest}

      _other ->
        {left, rest}
    end
  end

  defp imp(tokens) do
    {left, rest} = either(tokens)

    case rest do
      ["->" | rest] ->
        {right, rest} = imp(rest)
        {{:imp, left, right}, rest}

      _other ->
        {left, rest}
    end
  end

  defp either(tokens) do
    {left, rest} = both(tokens)
    more_either(left, rest)
  end

  defp more_either(left, [op | rest]) when op in ["|", "^"] do
    {right, rest} = both(rest)
    more_either({if(op == "|", do: :or, else: :xor), left, right}, rest)
  end

  defp more_either(left, rest), do: {left, rest}

  defp both(tokens) do
    {left, rest} = single(tokens)
    more_both(left, rest)
  end

  defp more_both(left, ["&" | rest]) do
    {right, rest} = single(rest)
    more_both({:and, left, right}, rest)
  end

  defp more_both(left, rest), do: {left, rest}

  defp single(["~" | rest]) do
    {tree, rest} = single(rest)
    {{:not, tree}, rest}
  end

  defp single([quantifier, "(" | rest]) when quantifier in ["all", "some"] do
    {tree, rest} = closed(rest)
    {{if(quantifier == "all", do: :all, else: :some), tree}, rest}
  end

  defp single(["(" | rest]), do: closed(rest)

  defp single([<<first, _::binary>> = name | rest]) when first in ?a..?z,
    do: {{:name, name}, rest}

  defp single([<<first, _::binary>> = name | rest]) when first in ?A..?Z,
    do: {{:property, name}, rest}

  defp single(_tokens), do: throw(:invalid)

  defp closed(tokens) do
    case iff(tokens) do
      {tree, [")" | rest]} -> {tree, rest}
      _open -> throw(:invalid)
    end
  end
end
