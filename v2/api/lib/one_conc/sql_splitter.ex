defmodule OneConc.SqlSplitter do
  @moduledoc "Separa um arquivo SQL em comandos, respeitando textos, comentários e blocos $$."

  def split(sql),
    do: sql |> scan("", []) |> Enum.reverse() |> Enum.reject(&(String.trim(&1) == ""))

  defp scan("", current, acc), do: [current | acc]
  defp scan("--" <> rest, current, acc), do: rest |> drop_line() |> scan(current, acc)
  defp scan(";" <> rest, current, acc), do: scan(rest, "", [current | acc])
  defp scan("$$" <> rest, current, acc), do: copy_until(rest, "$$", current <> "$$", acc)
  defp scan("'" <> rest, current, acc), do: copy_until(rest, "'", current <> "'", acc)

  defp scan(<<char::utf8, rest::binary>>, current, acc),
    do: scan(rest, <<current::binary, char::utf8>>, acc)

  defp copy_until(text, delimiter, current, acc) do
    [inside, rest] = String.split(text, delimiter, parts: 2)
    scan(rest, current <> inside <> delimiter, acc)
  end

  defp drop_line(text) do
    case String.split(text, "\n", parts: 2) do
      [_comment, rest] -> "\n" <> rest
      [_comment] -> ""
    end
  end
end
