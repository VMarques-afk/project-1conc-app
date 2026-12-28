defmodule OneConc.NewsTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.News
  alias OneConc.News.Feed
  alias OneConc.Workers.FetchNews

  defp ago(days),
    do: DateTime.utc_now() |> DateTime.add(-days, :day) |> DateTime.truncate(:second)

  defp rss(items),
    do:
      ~s(<?xml version="1.0" encoding="utf-8"?><rss version="2.0"
      xmlns:content="http://purl.org/rss/1.0/modules/content/"
      xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Canal</title>#{items}</channel></rss>)

  defp chamber(slug, title, credit, opts \\ []) do
    image = opts[:image] || "https://www.camara.leg.br/midias/image/foto.jpg"

    """
    <item><title><![CDATA[#{title}]]></title>
    <link>#{opts[:link] || "https://www.camara.leg.br/noticias/#{slug}"}</link>
    <pubDate>#{DateTime.to_iso8601(opts[:date] || ago(1))}</pubDate>
    <description><![CDATA[Linha fina da notícia]]></description>
    <content:encoded><![CDATA[<div class="midia-creditos"><em>#{credit}</em></div>
    <img src="#{image}" /><div class="midia-legenda">Uma legenda comprida que não faz parte do texto</div>
    <p>O texto traz <a href="x">uma regra nova</a> para quem estuda, com&nbsp;detalhes &amp; prazos.</p>
    <p>Curto</p>#{opts[:extra]}]]></content:encoded></item>
    """
  end

  defp agency(slug, title, lead, creator \\ "Agência Brasil") do
    """
    <item><title>#{title}</title>
    <link>https://agenciabrasil.ebc.com.br/concursos/#{slug}</link>
    <imagem-destaque>https://imagens.ebc.com.br/#{slug}.jpg</imagem-destaque>
    <description>&lt;p&gt;&lt;img src="logo"&gt;&lt;/p&gt;&lt;p&gt;#{lead}&lt;/p&gt;</description>
    <pubDate>#{DateTime.to_iso8601(ago(2))}</pubDate><dc:creator>#{creator}</dc:creator></item>
    """
  end

  defp stub_feeds(feeds, pages \\ %{}) do
    Req.Test.stub(OneConc.HTTP, fn conn ->
      cond do
        page = pages[conn.request_path] -> send_resp(conn, 200, page)
        feed = feeds[conn.host] -> send_resp(conn, 200, rss(feed))
        true -> send_resp(conn, 200, rss(""))
      end
    end)
  end

  defp journal(area) do
    (%{area: area}
     |> user_fixture()
     |> conn_for()
     |> get("/api/journal")
     |> json_response(200))[
      "items"
    ]
  end

  defp titles(items), do: items |> Enum.map(& &1["title"]) |> Enum.sort()

  test "guarda texto limpo, com fonte e crédito, sem repetir na segunda rodada" do
    stub_feeds(%{
      "www.camara.leg.br" =>
        chamber("1", "Lei fixa penas para crime digital", "Ana Lima / Câmara dos Deputados")
    })

    assert :ok = perform_job(FetchNews, %{})
    assert :ok = perform_job(FetchNews, %{})

    assert [item] = journal("policial")

    assert %{
             "kind" => "noticia",
             "section" => "Legislação",
             "source" => "Agência Câmara de Notícias",
             "summary" => "Linha fina da notícia",
             "paragraphs" => [
               "O texto traz uma regra nova para quem estuda, com detalhes & prazos."
             ],
             "imageUrl" => "https://www.camara.leg.br/midias/image/foto.jpg",
             "imageCredit" => "Ana Lima / Câmara dos Deputados",
             "officialUrl" => "https://www.camara.leg.br/noticias/1",
             "priority" => "Regra nova"
           } = item
  end

  test "foto de terceiros ou de outro endereço não é usada" do
    stub_feeds(%{
      "www.camara.leg.br" =>
        chamber("1", "Lei muda penas do crime A", "Depositphotos") <>
          chamber("2", "Lei muda penas do crime B", "Ana / Câmara dos Deputados",
            image: "https://exemplo.com/foto.jpg"
          )
    })

    assert :ok = perform_job(FetchNews, %{})
    assert [_, _] = items = journal("policial")
    assert Enum.all?(items, &(&1["imageUrl"] == nil and &1["imageCredit"] == nil))
  end

  test "a foto da Agência Brasil e a do Senado dependem do crédito na página" do
    lead = "O órgão terá concurso público com vagas para nível superior em todo o país."

    senate = """
    <item><title>Senado aprova projeto sobre crimes na internet</title>
    <link>https://www12.senado.leg.br/noticias/materias/a</link>
    <description>O projeto aumenta as penas para crimes cometidos pela internet no país.</description>
    <pubDate>#{DateTime.to_iso8601(ago(1))}</pubDate></item>
    <item><title>Áudio: Senado aprova projeto sobre crimes</title>
    <link>https://www12.senado.leg.br/noticias/audios/b</link>
    <description>O projeto aumenta as penas para crimes cometidos pela internet no país.</description>
    <pubDate>#{DateTime.to_iso8601(ago(1))}</pubDate></item>
    """

    stub_feeds(
      %{
        "agenciabrasil.ebc.com.br" =>
          agency("a", "Órgão A abre vagas", lead) <> agency("b", "Órgão B abre vagas", lead),
        "www12.senado.leg.br" => senate
      },
      %{
        "/concursos/a" => ~s(<img src="x" title="José Cruz/Agência Brasil" id="media-1">),
        "/concursos/b" =>
          ~s(<img src="x" title="Reuters/Fulano/Proibida reprodução" id="media-2">),
        "/noticias/materias/a" =>
          ~s(<img class="fonteslide" src="/noticias/materias/a/f.jpg/mural" credito="Ana/Agência Senado">)
      }
    )

    assert :ok = perform_job(FetchNews, %{})
    photos = Map.new(journal("ti"), &{&1["title"], &1["imageUrl"]})

    assert photos == %{
             "Órgão A abre vagas" => "https://imagens.ebc.com.br/a.jpg",
             "Órgão B abre vagas" => nil,
             "Senado aprova projeto sobre crimes na internet" =>
               "https://www12.senado.leg.br/noticias/materias/a/f.jpg/mural"
           }
  end

  test "descarta parceiro, texto com reprodução proibida, link de fora e notícia velha" do
    lead = "O órgão terá concurso público com vagas para nível superior em todo o país."

    stub_feeds(%{
      "agenciabrasil.ebc.com.br" => agency("r", "Parceiro", lead, "Fulano - Repórter da Reuters"),
      "www.camara.leg.br" =>
        chamber("1", "Lei muda penas do crime A", "x",
          extra: "<p>É proibida a reprodução deste conteúdo em outros sites.</p>"
        ) <>
          chamber("2", "Lei muda penas do crime B", "x", link: "https://exemplo.com/2") <>
          chamber("3", "Lei muda penas do crime C", "x", link: "javascript:alert(1)") <>
          chamber("4", "Lei muda penas do crime D", "x", date: ago(200))
    })

    assert :ok = perform_job(FetchNews, %{})
    assert journal("policial") == []
  end

  test "separa por área: concurso geral vai para todas, o de carreira só para a sua" do
    assert {"concursos", ~w(direito policial ti)} =
             News.classify("CNU 2: servidor pode indicar órgão", "")

    assert {"concursos", ["policial"]} =
             News.classify("Lei fixa idade máxima para ingresso nas polícias", "")

    assert {"concursos", ["ti"]} =
             News.classify("Dataprev abre inscrições de concurso para 212 vagas", "")

    assert {"governo", areas} =
             News.classify("Câmara aprova regras para provedores em investigações criminais", "")

    assert "policial" in areas

    assert {"governo", ["ti"]} =
             News.classify("Projeto da Lei Geral de Inteligência Artificial fica para depois", "")

    for title <- [
          "Polícia do Rio apura morte de jovem",
          "Mega-Sena: concurso de hoje sorteia R$ 5 milhões",
          "Lula anuncia novos ministros",
          "Lei cria o Dia Nacional do Queijo"
        ],
        do: refute(News.classify(title, ""), title)

    refute News.classify("DF cria estatal para o banco", "Lei após operação da Polícia Federal.")
  end

  test "a prioridade é recente, tem motivo e não repete a mesma lei" do
    now = System.system_time(:millisecond)
    day = :timer.hours(24)

    item = fn id, title, section, days, summary ->
      %{
        id: id,
        kind: "noticia",
        title: title,
        summary: summary,
        paragraphs: [],
        section: section,
        published_at_ms: now - days * day
      }
    end

    reasons =
      [
        item.("a", "Lei fixa idade", "Legislação", 1, "A Lei 15.598/26 foi promulgada."),
        item.("b", "Ingresso na PM muda", "Editais & Bancas", 1, "Pela Lei 15.598, de 2026."),
        item.("c", "Inscrição termina domingo", "Editais & Bancas", 2, ""),
        item.("d", "Comissão aprova projeto", "Legislação", 2, "Texto vira lei depois."),
        item.("e", "Lei antiga", "Legislação", 40, "")
      ]
      |> News.prioritize()
      |> Map.new(&{&1.id, &1.priority})

    assert reasons == %{"a" => "Regra nova", "b" => nil, "c" => "Prazo", "d" => nil, "e" => nil}
  end

  test "uma fonte fora do ar não derruba as outras; todas fora é falha" do
    Req.Test.stub(OneConc.HTTP, fn
      %{host: "www.camara.leg.br"} = conn ->
        send_resp(conn, 200, rss(chamber("1", "Lei muda penas do crime", "x")))

      conn ->
        send_resp(conn, 500, "")
    end)

    ExUnit.CaptureLog.capture_log(fn -> assert :ok = perform_job(FetchNews, %{}) end)
    assert titles(journal("policial")) == ["Lei muda penas do crime"]

    Req.Test.stub(OneConc.HTTP, &send_resp(&1, 500, ""))

    ExUnit.CaptureLog.capture_log(fn ->
      assert {:error, _} = perform_job(FetchNews, %{})
    end)
  end

  test "notícia vencida sai do banco" do
    stub_feeds(%{"www.camara.leg.br" => chamber("1", "Lei muda penas do crime", "x")})
    assert :ok = perform_job(FetchNews, %{})
    Repo.update_all(from(n in "news_items"), set: [published_at: DateTime.add(ago(200), 0)])
    stub_feeds(%{})
    assert :ok = perform_job(FetchNews, %{})
    assert Repo.aggregate("news_items", :count) == 0
  end

  test "XML inválido ou com entidades próprias é recusado" do
    bomb =
      ~s(<!DOCTYPE r [<!ENTITY a "aaaa">]><rss><channel><item><title>&a;</title></item></channel></rss>)

    assert {:error, :invalid_feed} = Feed.parse(bomb)
    assert {:error, :invalid_feed} = Feed.parse("<html><body>fora do ar")
  end

  test "entende as datas das três agências" do
    for text <- [
          "Mon, 28 Dec 2026 13:45:00 -0300",
          "Mon, 28 Dec 2026 16:45:00 GMT",
          "2026-12-28T16:45:00Z"
        ],
        do: assert(DateTime.compare(Feed.date(text), ~U[2026-12-28 16:45:00Z]) == :eq)

    assert Feed.date("ontem") == nil
  end
end
