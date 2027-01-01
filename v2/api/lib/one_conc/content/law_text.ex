defmodule OneConc.Content.LawText do
  @moduledoc """
  Transforma a página de uma lei no Planalto em trechos prontos para o acervo.

  O texto é o oficial: saem apenas o que está riscado (revogado) e as notas do editor,
  como "(Redação dada pela Lei nº ...)".
  """

  @max_chars 1400
  # Uma página pode citar artigos de outras leis; um salto maior que este é citação.
  @max_jump 60

  @cp1252 %{
    0x85 => "…",
    0x91 => "‘",
    0x92 => "’",
    0x93 => "“",
    0x94 => "”",
    0x95 => "•",
    0x96 => "–",
    0x97 => "—"
  }
  @entities %{
    "nbsp" => " ",
    "ordm" => "º",
    "ordf" => "ª",
    "sect" => "§",
    "quot" => "\"",
    "amp" => "&",
    "lt" => "<",
    "gt" => ">",
    "ndash" => "–",
    "mdash" => "—",
    "ldquo" => "“",
    "rdquo" => "”",
    "deg" => "º"
  }
  @accents %{
    "acute" => "\u0301",
    "grave" => "\u0300",
    "circ" => "\u0302",
    "tilde" => "\u0303",
    "uml" => "\u0308",
    "cedil" => "\u0327"
  }

  @article ~r/^Art\s*\.?\s*(\d{1,2}\.\d{3}|\d+)(?:\s*[ºo°ª]\.?)?((?:\s?-[A-Z]{1,2})?)(?![\w])/u
  @heading ~r/^(PARTE|LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\b\s*([IVXLCDM]+(?:-[A-Z])?|ÚNIC[OA]|GERAL|ESPECIAL|COMPLEMENTAR)?\b[\s.:–-]*(.*)$/iu
  @levels %{"PA" => 1, "LI" => 2, "TÍ" => 3, "TI" => 3, "CA" => 4, "SE" => 5, "SU" => 6}
  @note ~r/\((?:Reda[çc][ãa]o|Inclu[íi]d|Vide|Revogad|Renumerad|Vig[êe]ncia|Regulament|Produ[çc][ãa]o de efeito|Promulga[çc][ãa]o|Express[ãa]o|Acrescid|Acrescentad|Alterad|Suprimid|Inciso|Par[áa]grafo|Al[íi]nea|Artigo|Mensagem|Convers[ãa]o|Texto compilado|Denomina[çc][ãa]o|Cap[íi]tulo|Se[çc][ãa]o|T[íi]tulo|Constitui[çc][ãa]o)[^()]*(?:\([^()]*\)[^()]*)*\)/iu

  # Nota que ficou sem parênteses ou sem o fechamento na própria página.
  @loose_note ~r/\s*\(?(?:Reda[çc][ãa]o dada|Inclu[íi]d[oa]) pel[ao] [^()]{0,80}$/iu
  # Data, assinaturas e disposições transitórias não entram.
  @ending ~r/^(Este texto n[ãa]o substitui|ATO DAS DISPOSI[ÇC][ÕO]ES CONSTITUCIONAIS|(Bras[íi]lia|Rio de Janeiro),? (em )?\d)/iu
  # Inciso ou parágrafo do qual só sobrou o número, porque o texto foi revogado.
  @orphan ~r/^(?:[IVXLCDM]+|[a-z]|§\s*\d+\s*[ºo°]?)(?:-[A-Z])?\s*[-–.):]*$/u

  @doc """
  Devolve `[%{topic, reference, content, first}]`. Opções: `:only`, intervalo de
  artigos; `:after`, linha a partir da qual a lei começa (a CLT vem dentro de um decreto).
  """
  def chunks(html, name, opts \\ []) do
    html
    |> articles(opts[:after])
    |> Enum.filter(&(opts[:only] == nil or &1.number in opts[:only]))
    |> Enum.chunk_by(& &1.topic)
    |> Enum.flat_map(&group/1)
    |> Enum.map(fn {articles, content} ->
      %{
        topic: hd(articles).topic || name,
        reference: "#{name}, #{label(articles)}",
        content: content,
        first: hd(articles).number
      }
    end)
  end

  @doc "Artigos vigentes, na ordem da lei."
  def articles(html, start_after \\ nil) do
    state = %{done: [], current: nil, headings: %{}, open: nil, rubric: []}

    html
    |> lines()
    |> skip_to(start_after)
    |> Enum.reduce_while(state, fn line, state ->
      cond do
        state.done != [] and
            line =~ @ending ->
          {:halt, state}

        article = article(line, state) ->
          {:cont, start(state, article, line)}

        heading = heading(line) ->
          {:cont, state |> close() |> open_heading(heading)}

        state.open && state.current == nil ->
          {:cont, name_heading(state, line)}

        # Nome do artigo logo depois do título do capítulo.
        state.current == nil and state.headings != %{} ->
          {:cont, %{state | rubric: [line]}}

        state.current ->
          {:cont, update_in(state.current.lines, &[line | &1])}

        true ->
          {:cont, state}
      end
    end)
    |> close()
    |> Map.fetch!(:done)
    |> Enum.reverse()
    |> Enum.reject(&empty?/1)
  end

  defp skip_to(lines, nil), do: lines
  defp skip_to(lines, marker), do: lines |> Enum.drop_while(&(&1 != marker)) |> Enum.drop(1)

  @doc "Texto da página, um parágrafo por linha, sem trechos riscados nem notas."
  def lines(html) do
    html
    |> to_utf8()
    |> String.replace(~r/<(script|style|head)\b.*?<\/\1>/isu, " ")
    |> String.replace(~r/<!--.*?-->/su, " ")
    |> String.replace(~r/<(strike|s|del)\b[^>]*>.*?<\/\1>/isu, " ")
    |> String.replace(
      ~r/<(span|p|font)\b[^>]*line-through[^>]*>.*?<\/\1>/isu,
      " "
    )
    |> String.replace(~r/\s+/u, " ")
    |> String.replace(
      ~r/<(br|\/?p|\/?h\d|\/?div|\/?td|\/?tr|\/?li|\/?blockquote)\b[^>]*>/iu,
      "\n"
    )
    |> String.replace(~r/<[^>]*>/u, "")
    |> entities()
    |> String.replace("\u00A0", " ")
    |> String.replace("\u00AD", "")
    |> String.split("\n")
    |> Enum.map(&clean/1)
    |> Enum.reject(&(&1 == "" or &1 =~ ~r/^[\s.;,*_-]+$/u or &1 =~ @orphan))
  end

  defp clean(line) do
    line
    |> String.replace(@note, " ")
    |> String.replace(@loose_note, "")
    |> String.replace(~r/\s+/u, " ")
    |> String.replace(~r/\s+([.;,:])/u, "\\1")
    |> String.trim()
  end

  # Quase todas as páginas são Windows-1252, sem avisar; algumas são UTF-16.
  defp to_utf8(<<0xFF, 0xFE, body::binary>>) do
    case :unicode.characters_to_binary(body, {:utf16, :little}) do
      text when is_binary(text) -> text
      # Sobra um byte no fim de algumas páginas.
      {_incomplete, text, _rest} -> text
    end
  end

  defp to_utf8(body) do
    if String.valid?(body),
      do: body,
      else: for(<<byte <- body>>, into: "", do: Map.get(@cp1252, byte, <<byte::utf8>>))
  end

  defp entities(text) do
    Regex.replace(~r/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));?/iu, text, fn
      _all, decimal, "", "" -> codepoint(String.to_integer(decimal))
      _all, "", hex, "" -> codepoint(String.to_integer(hex, 16))
      all, "", "", name -> named(all, name)
    end)
  end

  defp codepoint(code) when code in 0x80..0x9F, do: Map.get(@cp1252, code, " ")
  defp codepoint(code) when code in 1..0xD7FF or code in 0xE000..0x10FFFF, do: <<code::utf8>>
  defp codepoint(_invalid), do: " "

  defp named(all, name) do
    case Regex.run(~r/^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i, name) do
      [_, letter, accent] -> String.normalize(letter <> @accents[accent], :nfc)
      nil -> Map.get(@entities, name, all)
    end
  end

  defp article(line, state) do
    with [_, digits, suffix] <- Regex.run(@article, line),
         number = digits |> String.replace(".", "") |> String.to_integer(),
         suffix = String.replace(suffix, ~r/[\s-]/u, ""),
         true <- follows?({number, suffix}, last(state)) do
      %{number: number, suffix: suffix}
    else
      _not_an_article -> nil
    end
  end

  defp last(%{current: %{number: number, suffix: suffix}}), do: {number, suffix}
  defp last(%{done: [%{number: number, suffix: suffix} | _]}), do: {number, suffix}
  defp last(_state), do: nil

  defp follows?({number, _suffix}, nil), do: number <= @max_jump

  # A mesma numeração repetida é uma redação alternativa e fica com o artigo anterior.
  defp follows?({number, suffix}, {previous, previous_suffix}) do
    number in (previous + 1)..(previous + @max_jump) or
      (number == previous and order(suffix) > order(previous_suffix))
  end

  defp order(suffix), do: {String.length(suffix), suffix}

  defp start(state, article, line) do
    {rubric, current} = take_rubric(state.current)
    state = close(%{state | current: current})

    lines = [line | rubric ++ state.rubric]
    article = Map.merge(article, %{topic: topic(state.headings), lines: lines})
    %{state | current: article, open: nil, rubric: []}
  end

  # "Homicídio simples" vem na linha anterior ao artigo a que dá nome.
  defp take_rubric(%{lines: [last | [_ | _] = rest]} = current) do
    if String.length(last) < 90 and last =~ ~r/^\p{Lu}[\p{L}\s,()-]+$/u and
         not (last =~ ~r/^Pena\b/u),
       do: {[last], %{current | lines: rest}},
       else: {[], current}
  end

  defp take_rubric(current), do: {[], current}

  defp close(%{current: nil} = state), do: state

  defp close(%{current: article} = state) do
    article = %{article | lines: Enum.reverse(article.lines)}
    %{state | done: [article | state.done], current: nil}
  end

  defp empty?(%{lines: lines}) do
    lines
    |> Enum.join(" ")
    |> String.replace(@article, "")
    |> String.replace(~r/\(?(vetado|revogado)[^)]*\)?/iu, "")
    |> String.replace(~r/[^\p{L}]/u, "")
    |> String.length() < 12
  end

  defp heading(line) do
    with true <- String.length(line) < 200,
         [_, kind, number, title] when number != "" <- Regex.run(@heading, line) do
      level = kind |> String.upcase() |> then(&level/1)
      {level, title}
    else
      _text -> nil
    end
  end

  defp level("SUB" <> _), do: 6
  defp level(kind), do: @levels[String.slice(kind, 0, 2)]

  defp open_heading(state, {level, title}) do
    headings = Map.filter(state.headings, fn {key, _} -> key < level end)
    %{state | headings: Map.put(headings, level, title), open: level, rubric: []}
  end

  defp name_heading(state, line) do
    named? = state.headings[state.open] != ""

    # A segunda linha só continua o título se também estiver em maiúsculas.
    if String.length(line) < 200 and (not named? or line == String.upcase(line)),
      do: update_in(state.headings[state.open], &String.trim("#{&1} #{line}")),
      else: %{state | open: nil, rubric: [line]}
  end

  defp topic(headings) do
    headings
    |> Enum.sort()
    |> Enum.map(fn {_level, title} -> title |> String.trim() |> readable() end)
    |> Enum.reject(&(&1 == ""))
    |> Enum.take(-2)
    |> case do
      [] -> nil
      titles -> titles |> Enum.join(" — ") |> String.slice(0, 160)
    end
  end

  @small ~w(a à ao aos as às com contra da das de do dos e em na nas no nos o os ou para pela pelas pelo pelos por sem sobre)
  defp readable(title) do
    title
    |> String.downcase()
    |> String.split(" ", trim: true)
    |> Enum.with_index()
    |> Enum.map_join(" ", fn {word, index} ->
      if index > 0 and word in @small, do: word, else: String.capitalize(word)
    end)
  end

  # Junta artigos curtos vizinhos e divide os longos, sempre dentro do mesmo capítulo:
  # assim, uma mudança na lei só mexe nos trechos daquele capítulo.
  defp group(articles) do
    articles
    |> Enum.flat_map(&split/1)
    |> Enum.chunk_while(
      nil,
      fn {article, text}, pending ->
        case pending do
          nil ->
            {:cont, {[article], text}}

          {members, joined} ->
            if String.length(joined) + String.length(text) <= @max_chars,
              do: {:cont, {members ++ [article], joined <> "\n" <> text}},
              else: {:cont, pending, {[article], text}}
        end
      end,
      fn
        nil -> {:cont, nil}
        pending -> {:cont, pending, nil}
      end
    )
  end

  defp split(article) do
    [first | rest] = article.lines
    text = Enum.join(article.lines, "\n")

    if String.length(text) <= @max_chars do
      [{article, text}]
    else
      # Cada parte repete o começo do artigo, senão um inciso sozinho perde o sentido.
      caput = Enum.find(article.lines, first, &(&1 =~ @article))
      prefix = "#{String.slice(caput, 0, 220)} […]"

      {parts, last} =
        Enum.reduce(rest, {[], first}, fn line, {parts, part} ->
          if String.length(part) + String.length(line) > @max_chars,
            do: {[part | parts], prefix <> "\n" <> line},
            else: {parts, part <> "\n" <> line}
        end)

      for part <- Enum.reverse([last | parts]), do: {article, part}
    end
  end

  defp label(articles) do
    case Enum.uniq(Enum.map(articles, &number/1)) do
      [one] -> "art. #{one}"
      many -> "arts. #{hd(many)} a #{List.last(many)}"
    end
  end

  defp number(%{number: number, suffix: suffix}) do
    ordinal = if number < 10, do: "#{number}º", else: "#{number}"
    if suffix == "", do: ordinal, else: "#{ordinal}-#{suffix}"
  end
end
