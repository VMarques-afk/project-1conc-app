defmodule OneConc.Confirmation.Arithmetic do
  @moduledoc """
  Contas exatas, em frações, para conferir respostas numéricas. A IA só traduz o enunciado para
  a expressão; quem calcula é este código. Aceita `+ - * / ^ ! %`, `C(n,k)` e `A(n,k)`.
  """
  @token ~r/\s*(\d+\.\d+|\d+|[CA](?=\()|[-+*\/^!%(),])/
  @max 200

  @doc "Devolve `{:ok, {numerador, denominador}}`, com a fração já reduzida."
  def eval(text) when is_binary(text) and byte_size(text) <= 300 do
    with {:ok, tokens} <- tokens(text, []),
         {value, []} <- sum(tokens) do
      {:ok, value}
    else
      _invalid -> :error
    end
  catch
    :invalid -> :error
  end

  def eval(_text), do: :error

  def compare({a, b}, {c, d}) do
    case a * d - c * b do
      0 -> :eq
      n when n > 0 -> :gt
      _negative -> :lt
    end
  end

  defp tokens(text, found) do
    case Regex.run(@token, text, return: :index) do
      [{0, size}, {start, length}] ->
        rest = binary_part(text, size, byte_size(text) - size)
        tokens(rest, [binary_part(text, start, length) | found])

      _none ->
        if String.trim(text) == "", do: {:ok, Enum.reverse(found)}, else: :error
    end
  end

  defp sum(tokens) do
    {left, rest} = product(tokens)
    more_sum(left, rest)
  end

  defp more_sum(left, [op | rest]) when op in ["+", "-"] do
    {{c, d}, rest} = product(rest)
    {a, b} = left
    more_sum(ratio(if(op == "+", do: a * d + c * b, else: a * d - c * b), b * d), rest)
  end

  defp more_sum(left, rest), do: {left, rest}

  defp product(tokens) do
    {left, rest} = unary(tokens)
    more_product(left, rest)
  end

  defp more_product({a, b}, ["*" | rest]) do
    {{c, d}, rest} = unary(rest)
    more_product(ratio(a * c, b * d), rest)
  end

  defp more_product({a, b}, ["/" | rest]) do
    {{c, d}, rest} = unary(rest)
    more_product(ratio(a * d, b * c), rest)
  end

  defp more_product(left, rest), do: {left, rest}

  defp unary(["-" | rest]) do
    {{a, b}, rest} = unary(rest)
    {{-a, b}, rest}
  end

  defp unary(tokens) do
    {base, rest} = postfix(tokens)

    case rest do
      ["^" | rest] ->
        {exponent, rest} = unary(rest)
        {power(base, exponent), rest}

      _other ->
        {base, rest}
    end
  end

  defp postfix(tokens) do
    {value, rest} = atom(tokens)
    more_postfix(value, rest)
  end

  defp more_postfix(value, ["!" | rest]), do: more_postfix({factorial(natural(value)), 1}, rest)
  defp more_postfix({a, b}, ["%" | rest]), do: more_postfix(ratio(a, b * 100), rest)
  defp more_postfix(value, rest), do: {value, rest}

  defp atom(["(" | rest]) do
    case sum(rest) do
      {value, [")" | rest]} -> {value, rest}
      _open -> throw(:invalid)
    end
  end

  defp atom([name, "(" | rest]) when name in ["C", "A"] do
    with {n, ["," | rest]} <- sum(rest), {k, [")" | rest]} <- sum(rest) do
      {n, k} = {natural(n), natural(k)}
      if k > n, do: throw(:invalid)
      arranged = div(factorial(n), factorial(n - k))
      {{if(name == "A", do: arranged, else: div(arranged, factorial(k))), 1}, rest}
    else
      _malformed -> throw(:invalid)
    end
  end

  defp atom([<<digit, _::binary>> = number | rest]) when digit in ?0..?9 do
    case String.split(number, ".") do
      [whole] ->
        {{String.to_integer(whole), 1}, rest}

      [whole, decimals] ->
        {ratio(String.to_integer(whole <> decimals), Integer.pow(10, byte_size(decimals))), rest}
    end
  end

  defp atom(_tokens), do: throw(:invalid)

  defp natural({n, 1}) when n in 0..@max, do: n
  defp natural(_value), do: throw(:invalid)

  defp factorial(0), do: 1
  defp factorial(n), do: Enum.product(1..n)

  defp power({a, b}, {e, 1}) when e in 0..@max, do: ratio(Integer.pow(a, e), Integer.pow(b, e))

  defp power({a, b}, {e, 1}) when e in -@max..-1//1,
    do: ratio(Integer.pow(b, -e), Integer.pow(a, -e))

  defp power(_base, _exponent), do: throw(:invalid)

  defp ratio(_n, 0), do: throw(:invalid)
  defp ratio(n, d) when d < 0, do: ratio(-n, -d)

  defp ratio(n, d) do
    common = Integer.gcd(n, d)
    {div(n, common), div(d, common)}
  end
end
