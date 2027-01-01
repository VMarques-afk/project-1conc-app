defmodule OneConc.News do
  @moduledoc """
  Notícias das agências públicas para o jornal: Agência Brasil, Câmara e Senado autorizam a
  reprodução com citação da fonte. Guardamos só a abertura do texto e o endereço original.
  A escolha é por palavras, sem IA.
  """
  import Ecto.Query
  alias OneConc.News.Feed
  alias OneConc.{HTTP, Repo}

  @agency "https://agenciabrasil.ebc.com.br"
  @chamber "https://www.camara.leg.br"
  @senate "https://www12.senado.leg.br"

  @sources [
    %{
      name: "Agência Brasil",
      host: @agency,
      images: "https://imagens.ebc.com.br/",
      feeds: for(topic <- ~w(concursos justica politica), do: "#{@agency}/rss/#{topic}/feed.xml"),
      # O robots.txt do site pede 10 segundos entre um acesso e outro.
      delay_ms: 10_000
    },
    %{
      name: "Agência Câmara de Notícias",
      host: @chamber,
      images: "#{@chamber}/midias/",
      feeds:
        for(
          topic <- ~w(SEGURANCA DIREITO-E-JUSTICA ADMINISTRACAO-PUBLICA CIENCIA-E-TECNOLOGIA),
          do: "#{@chamber}/noticias/rss/dinamico/#{topic}"
        ),
      delay_ms: 1_000
    },
    %{
      name: "Agência Senado",
      host: @senate,
      images: "#{@senate}/noticias/",
      feeds: ["#{@senate}/noticias/feed/todasnoticias/RSS"],
      delay_ms: 1_000
    }
  ]

  # Cada notícia nova pode abrir uma página para conferir o crédito da foto.
  @per_run 8
  @max_age_days 180
  @priority_days 15
  @priorities 6

  @areas ~w(direito policial ti)

  # Banco de imagens, assessorias e agências estrangeiras aparecem nas mesmas páginas, mas a
  # autorização de uso não é das casas que publicam: nesses casos o site mostra um desenho.
  @own_photo ~r/câmara dos deputados|agência câmara|agência senado|agência brasil\b/iu
  @not_own ~r/reuters|getty|depositphotos|shutterstock|istock|afp|lusa\b|divulgação/iu
  @forbidden ~r/proibid[ao] (?:a )?reprodução|reprodução proibida/iu
  @partner ~r/reuters|\blusa\b|\brtp\b|\bansa\b|xinhua|prensa latina|telesur|deutsche welle/iu

  @contest ~r/concursos? públicos?|\bconcurso (?:para|da|do|de|com|terá)|terá concurso|\bconcurseir|\bcnu ?\d?\b|concurso nacional unificado|\bpnd\b|\bcebraspe\b|cesgranrio|limite de idade|idade máxima para (?:ingresso|concorrer)/iu
  @not_contest ~r/mega-sena|loteria|concurso (?:de pessoas|cultural|de redação|de fotografia|de beleza)/iu

  # Assunto de prova é regra: fato policial, agenda e declaração política ficam de fora.
  @rule ~r/\bleis?\b|\bprojeto\b|\bdecreto\b|medida provisória|constitui[çc]|\bpec\b|emenda constitucional|código (?:penal|civil|de|eleitoral|tribut)|\bcomissão aprova|\bcâmara aprov|\bsenado aprov|\bsanciona|\bpromulga|\bsúmula|\bstf (?:decid|defin|fix|valid|derrub)|\bstj (?:decid|defin|fix)|marco legal/iu

  @subjects %{
    "direito" =>
      ~r/constitucion|código (?:penal|civil|de processo|de defesa)|processo (?:penal|civil|judicial|administrativo)|processos judiciais|judiciári|judicia[il]|\btribuna[il]|\bstf\b|\bstj\b|desembargador|servidor(?:es)? públic|administração pública|licitaç|improbidade|tribut|previdenci|direito (?:penal|civil|administrativo|do trabalho)|\bcrimes?\b|\bpenas?\b|criminaliza|escala 6x1|trabalhista/iu,
    "policial" =>
      ~r/políci|policia[il]|segurança pública|\bcrimes?\b|\bpenas?\b|criminaliza|código penal|porte de arma|bombeiros? militar|presídi|penitenci|facç|organizaç(?:ão|ões) criminosa|investigaç(?:ão|ões) crimina|trânsito|\bcnh\b|maria da penha|violência contra/iu,
    "ti" =>
      ~r/tecnologia da informação|inteligência artificial|segurança digital|cibersegurança|cibern|proteção de dados|dados pessoais|\blgpd\b|\binternet\b|big techs?|economia digital|mercado digital|software|governo digital|agência de dados/iu
  }

  # Um concurso com carreira definida só interessa à área dele; os gerais, a todas.
  @careers %{
    "direito" =>
      ~r/\btribuna[il]|\btj|\btrf|\btre\b|\btrt\b|advoga|\boab\b|procurador|magistratur|ministério público|defensoria|\binss\b/iu,
    "policial" =>
      ~r/políci|policia[il]|bombeiro|\bpm\b|marinha|exército|aeronáutica|guarda munic/iu,
    "ti" => ~r/dataprev|serpro|tecnologia da informação|banco central|receita federal|\bbacen\b/iu
  }

  @deadline ~r/inscriç(?:ão|ões)|\bprazo\b|termina(?:m)?\b|último dia|abre(?:m)? /iu
  @new_law ~r/^(?:nova )?lei\b|\bpromulgad|\bsancionad|\bsanciona\b|entra em vigor|\bmedida provisória\b|\bdecreto\b|lei (?:complementar )?\d{1,3}(?:\.\d{3})?[,\/]/iu
  @ruling ~r/\b(?:stf|stj|supremo)\b.*\b(?:decid|defin|fix|valid|derrub)/iu

  def sources, do: @sources

  @doc "Busca uma fonte. Uma página fora do ar não derruba as outras."
  def collect(source) do
    results = source.feeds |> with_pause(source) |> Enum.map(&fetch_feed(&1, source))
    errors = for {:error, reason} <- results, do: reason

    found =
      results
      |> Enum.flat_map(fn
        {:ok, items} -> items
        {:error, _reason} -> []
      end)
      |> Enum.uniq_by(& &1.url)

    known = known(found)

    saved =
      found
      |> Enum.reject(&MapSet.member?(known, &1.url))
      |> Enum.sort_by(& &1.published_at, {:desc, DateTime})
      |> Enum.take(@per_run)
      |> with_pause(source)
      |> Enum.map(&(&1 |> put_photo(source) |> save()))

    {length(saved), errors}
  end

  def prune do
    limit = DateTime.add(DateTime.utc_now(), -@max_age_days, :day)
    Repo.delete_all(from(n in "news_items", where: n.published_at < ^limit))
    :ok
  end

  @doc "Notícias da área, da mais nova para a mais antiga."
  def list(area) do
    from(n in "news_items",
      where: ^area in n.areas,
      order_by: [desc: n.published_at, desc: n.id],
      limit: 80,
      select: %{
        id: type(n.id, :binary_id),
        source: n.source,
        section: n.section,
        title: n.title,
        summary: n.summary,
        paragraphs: n.paragraphs,
        image_url: n.image_url,
        image_credit: n.image_credit,
        official_url: n.url,
        published_at: type(n.published_at, :utc_datetime_usec)
      }
    )
    |> Repo.all()
  end

  @doc """
  Diz por que cada item merece destaque agora, ou `nil`. Só entram os mais recentes, e duas
  agências falando da mesma lei contam uma vez.
  """
  def prioritize(items) do
    limit = System.system_time(:millisecond) - :timer.hours(24 * @priority_days)

    chosen =
      items
      |> Enum.filter(&(&1.published_at_ms >= limit))
      |> Enum.map(&{&1, reason(&1)})
      |> Enum.reject(fn {_item, reason} -> is_nil(reason) end)
      |> Enum.uniq_by(fn {item, reason} -> law_number(item, reason) || item.id end)
      |> Enum.take(@priorities)
      |> Map.new(fn {item, reason} -> {item.id, reason} end)

    Enum.map(items, &Map.put(&1, :priority, chosen[&1.id]))
  end

  defp reason(%{kind: "lei"}), do: "Regra nova"
  defp reason(%{kind: "edital"}), do: nil

  defp reason(item) do
    text = "#{item.title}. #{item.summary}"

    cond do
      item.section == "Editais & Bancas" and item.title =~ @deadline -> "Prazo"
      text =~ @new_law and not (item.title =~ ~r/\bprojeto\b|comissão/iu) -> "Regra nova"
      item.section == "Editais & Bancas" -> "Concurso"
      item.title =~ @ruling -> "Decisão"
      true -> nil
    end
  end

  defp law_number(item, "Regra nova") do
    text = Enum.join([item.title, item.summary | item.paragraphs], " ")

    case Regex.run(~r/\blei (?:complementar )?(?:nº )?(\d{1,3}(?:\.\d{3})?)[,\/ ]/iu, text) do
      [_, number] -> {:law, number}
      nil -> nil
    end
  end

  defp law_number(_item, _reason), do: nil

  # --- Leitura -------------------------------------------------------------------------------

  defp fetch_feed(url, source) do
    with {:ok, body} <- get(url),
         {:ok, items} <- Feed.parse(body) do
      {:ok, items |> Enum.map(&build(&1, source)) |> Enum.reject(&is_nil/1)}
    else
      {:error, reason} -> {:error, "#{url}: #{inspect(reason)}"}
    end
  end

  # `decode_body: false`: o Req não deve interpretar nada do que vem de fora.
  defp get(url) do
    case Req.get(HTTP.new(url: url, decode_body: false, redirect: false)) do
      {:ok, %{status: 200, body: body}} when is_binary(body) -> {:ok, body}
      {:ok, %{status: status}} -> {:error, status}
      {:error, error} -> {:error, Exception.message(error)}
    end
  end

  defp build(raw, source) do
    html = raw["encoded"] || raw["description"] || ""
    title = Feed.text(raw["title"] || "")
    paragraphs = Feed.paragraphs(html)
    {summary, paragraphs} = lead(raw, paragraphs)
    published_at = Feed.date(raw["pubDate"])

    with true <- title != "" and not String.starts_with?(title, "Áudio:"),
         true <- is_binary(summary),
         true <- String.starts_with?(raw["link"] || "", source.host <> "/"),
         true <- recent?(published_at),
         false <- html =~ @forbidden or (raw["creator"] || "") =~ @partner,
         {section, areas} <- classify(title, summary) do
      %{
        url: raw["link"],
        source: source.name,
        section: section,
        areas: areas,
        title: title,
        summary: shorten(summary, 400),
        paragraphs: paragraphs |> Enum.take(3) |> Enum.map(&shorten(&1, 700)),
        published_at: Enum.min([published_at, now()], DateTime),
        photo: feed_photo(raw)
      }
    else
      _discarded -> nil
    end
  end

  # A Câmara manda a linha fina à parte; nas outras, o primeiro parágrafo abre a notícia.
  defp lead(%{"encoded" => _, "description" => line}, paragraphs) when line != "",
    do: {Feed.text(line), paragraphs}

  defp lead(_raw, [first | rest]), do: {first, rest}
  defp lead(_raw, []), do: {nil, []}

  defp recent?(nil), do: false
  defp recent?(date), do: DateTime.diff(now(), date, :day) < @max_age_days

  defp shorten(text, size) do
    if String.length(text) <= size,
      do: text,
      else: (text |> String.slice(0, size) |> String.replace(~r/\s+\S*$/u, "")) <> "…"
  end

  @doc """
  Seção e áreas de uma notícia, ou `nil` quando não é assunto de concurso. Em governo, a área
  sai do título: o resumo cita polícia ou tribunal de passagem em notícias de outro assunto.
  """
  def classify(title, summary) do
    text = "#{title}. #{summary}"

    cond do
      text =~ @contest and not (text =~ @not_contest) -> {"concursos", contest_areas(text)}
      text =~ @rule -> with [_ | _] = areas <- matching(@subjects, title), do: {"governo", areas}
      true -> nil
    end
    |> case do
      {_section, _areas} = result -> result
      _none -> nil
    end
  end

  defp contest_areas(text) do
    case matching(@careers, text) do
      [] -> @areas
      areas -> areas
    end
  end

  defp matching(patterns, text), do: Enum.filter(@areas, &(text =~ patterns[&1]))

  # --- Foto ----------------------------------------------------------------------------------

  defp feed_photo(%{"encoded" => html}) do
    with [_, credit] <- Regex.run(~r/<div class="midia-creditos">(.*?)<\/div>/su, html),
         [_, url] <- Regex.run(~r/<img[^>]*\bsrc="([^"]+)"/u, html) do
      {url, credit}
    else
      _none -> nil
    end
  end

  defp feed_photo(%{"imagem-destaque" => url}) when url != "", do: {:page, url}
  defp feed_photo(_raw), do: :page

  defp put_photo(item, source) do
    {photo, item} = Map.pop!(item, :photo)

    with {url, credit} <- find_photo(photo, item.url, source),
         credit = Feed.text(credit),
         true <- String.starts_with?(url, source.images),
         true <- credit =~ @own_photo and not (credit =~ @not_own) do
      Map.merge(item, %{image_url: url, image_credit: credit})
    else
      _no_photo -> Map.merge(item, %{image_url: nil, image_credit: nil})
    end
  end

  # O RSS da Agência Brasil traz a foto sem o autor; o do Senado, nem a foto.
  defp find_photo({:page, url}, page, _source) do
    with {:ok, html} <- get(page),
         [tag] <- Regex.run(~r/<img[^>]*\bid="media-\d+"[^>]*>/u, html),
         [_, credit] <- Regex.run(~r/\btitle="([^"]+)"/u, tag),
         do: {url, credit}
  end

  defp find_photo(:page, page, source) do
    with {:ok, html} <- get(page),
         [tag] <- Regex.run(~r/<img class="fonteslide[^>]*>/u, html),
         [_, path] <- Regex.run(~r/\bsrc="(\/noticias\/[^"]+)"/u, tag),
         [_, credit] <- Regex.run(~r/\bcredito="([^"]+)"/u, tag),
         do: {source.host <> path, credit}
  end

  defp find_photo(photo, _page, _source), do: photo

  # --- Banco ---------------------------------------------------------------------------------

  defp known(items) do
    urls = Enum.map(items, & &1.url)
    MapSet.new(Repo.all(from(n in "news_items", where: n.url in ^urls, select: n.url)))
  end

  defp save(item) do
    row = Map.merge(item, %{id: Ecto.UUID.bingenerate(), inserted_at: now()})
    Repo.insert_all("news_items", [row], on_conflict: :nothing, conflict_target: :url)
  end

  defp now, do: DateTime.utc_now()

  # Pausa entre um acesso e outro ao mesmo site.
  defp with_pause(list, source) do
    delay = Application.get_env(:one_conc, :news_delay_ms, source.delay_ms)

    Stream.map(list, fn element ->
      Process.sleep(delay)
      element
    end)
  end
end
