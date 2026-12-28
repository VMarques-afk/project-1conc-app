defmodule OneConc.News.Feed do
  @moduledoc "Lê um RSS oficial e devolve texto puro: nada de HTML segue adiante."

  @fields ~w(title link description pubDate encoded creator imagem-destaque)
  @months ~w(Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec)
  @entities %{
    "amp" => "&",
    "lt" => "<",
    "gt" => ">",
    "quot" => "\"",
    "apos" => "'",
    "nbsp" => " "
  }

  @doc "Itens do RSS como mapas de texto, na ordem do arquivo."
  def parse(xml) when is_binary(xml) do
    state = %{items: [], item: nil, field: nil, text: []}

    # `disallow_entities`: um XML de fora não pode definir entidades nem abrir arquivos.
    case :xmerl_sax_parser.stream(xml, [
           :disallow_entities,
           event_fun: &event/3,
           event_state: state,
           external_entities: :none
         ]) do
      {:ok, %{items: items}, _rest} -> {:ok, Enum.reverse(items)}
      _error -> {:error, :invalid_feed}
    end
  end

  defp event({:startElement, _uri, ~c"item", _name, _attrs}, _location, state),
    do: %{state | item: %{}, field: nil}

  defp event({:endElement, _uri, ~c"item", _name}, _location, %{item: item} = state)
       when is_map(item),
       do: %{state | items: [item | state.items], item: nil}

  defp event({:startElement, _uri, name, _qualified, _attrs}, _location, %{item: item} = state)
       when is_map(item) do
    name = List.to_string(name)
    if name in @fields, do: %{state | field: name, text: []}, else: state
  end

  defp event({:characters, chars}, _location, %{field: field} = state) when is_binary(field),
    do: %{state | text: [state.text, List.to_string(chars)]}

  defp event({:endElement, _uri, name, _qualified}, _location, %{field: field} = state)
       when is_binary(field) do
    if List.to_string(name) == field do
      text = state.text |> IO.iodata_to_binary() |> String.trim()
      %{state | item: Map.put_new(state.item, field, text), field: nil, text: []}
    else
      state
    end
  end

  defp event(_event, _location, state), do: state

  @doc "Parágrafos de verdade de um HTML: sem legendas, listas de links nem entretítulos."
  def paragraphs(html) do
    html
    |> String.replace(~r/<h3>\s*Notícias relacionadas.*?<\/ul>/su, "\n")
    |> String.replace(~r/<div class="midia-(creditos|legenda)">.*?<\/div>/su, "\n")
    |> String.replace(~r/<(script|style|table|blockquote)\b.*?<\/\1>/su, "\n")
    |> String.split(~r/<\/?(?:p|div|br|h\d|ul|ol|li|figure)\b[^>]*>|\n/u)
    |> Enum.map(&text/1)
    |> Enum.filter(&(String.length(&1) >= 40))
  end

  @doc "Texto de uma linha, sem marcação."
  def text(html) do
    html
    |> String.replace(~r/<[^>]*>/u, "")
    |> unescape()
    |> String.replace(~r/[\s\x{00A0}\x{200B}]+/u, " ")
    |> String.trim()
  end

  defp unescape(text) do
    Regex.replace(~r/&(#x?)?([[:alnum:]]{1,8});/u, text, fn
      _all, "#", code -> character(Integer.parse(code), code)
      _all, "#x", code -> character(Integer.parse(code, 16), code)
      all, "", name -> Map.get(@entities, name, all)
    end)
  end

  defp character({code, ""}, _raw)
       when code in 0x20..0xD7FF or code in 0xE000..0x10FFFF,
       do: <<code::utf8>>

  defp character(_invalid, _raw), do: " "

  @doc "Datas como `Mon, 28 Dec 2026 13:45:00 -0300`, `... GMT` ou ISO 8601."
  def date(text) when is_binary(text) do
    case Regex.run(~r/(\d{1,2}) (\w{3}) (\d{4}) (\d{2}:\d{2}:\d{2}) (GMT|[+-]\d{4})/, text) do
      [_, day, month, year, time, zone] -> rfc822(day, month, year, time, zone)
      nil -> iso(text)
    end
  end

  def date(_missing), do: nil

  defp rfc822(day, month, year, time, zone) do
    with index when is_integer(index) <- Enum.find_index(@months, &(&1 == month)) do
      month = String.pad_leading("#{index + 1}", 2, "0")
      zone = if zone == "GMT", do: "Z", else: String.replace(zone, ~r/(\d{2})$/, ":\\1")
      iso("#{year}-#{month}-#{String.pad_leading(day, 2, "0")}T#{time}#{zone}")
    end
  end

  defp iso(text) do
    case DateTime.from_iso8601(text) do
      {:ok, date, _offset} -> %{date | microsecond: {0, 6}}
      _error -> nil
    end
  end
end
