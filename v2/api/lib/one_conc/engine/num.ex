defmodule OneConc.Engine.Num do
  @moduledoc "Aritmética com a mesma semântica de arredondamento do motor original em JavaScript."

  def clamp(value, min, max), do: Kernel.max(min, Kernel.min(max, value))

  @doc "Equivale a `Number(x.toFixed(digits))`."
  def fixed(value, digits), do: Float.round(value / 1, digits) + 0.0

  @doc "Equivale a `Math.round(x)` (meio sobe, inclusive em negativos)."
  def js_round(value), do: floor(value + 0.5)

  def format(value, digits),
    do: value |> fixed(digits) |> :erlang.float_to_binary(decimals: digits)

  def signed(value, digits) do
    sign = if value >= 0, do: "+", else: ""
    sign <> format(value, digits)
  end
end
