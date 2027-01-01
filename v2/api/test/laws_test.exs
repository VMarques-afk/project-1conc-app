defmodule OneConc.LawsTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.Catalog.Blueprints
  alias OneConc.Content.{Knowledge, Laws, LawText, Precedents}
  alias OneConc.Study.Cards
  alias OneConc.Workers.{EmbedLibrary, SyncLaws}

  @page """
  <html><head><title>x</title></head><body>
  <p>C&Oacute;DIGO PENAL</p><p>O PRESIDENTE DA REP&Uacute;BLICA</p>
  <p>T&Iacute;TULO I<br>DOS CRIMES CONTRA A PESSOA</p><p>CAP&Iacute;TULO I<br>DOS CRIMES CONTRA A VIDA</p>
  <p><strong>Homic&iacute;dio simples</strong></p>
  <p>Art. 12. Matar algu&eacute;m:</p><p>Pena - reclus&atilde;o, de seis a vinte anos.</p>
  <p><strike>VI - texto antigo revogado;</strike> <a href="x">(Reda&ccedil;&atilde;o dada pela Lei n&ordm; 1 (nova), de 2020)</a></p>
  <p>VII -&nbsp;<strike>outro texto antigo</strike></p>
  <p>Infantic&iacute;dio</p>
  <p>Art. 13 - Matar, sob a influ&ecirc;ncia do estado puerperal, o pr&oacute;prio filho.</p>
  <p>Art. 4&ordm; de outra lei, citado aqui, n&atilde;o abre um artigo novo.</p>
  <p>Art. 13-A. (VETADO)</p>
  <p>CAP&Iacute;TULO II<br>DAS LES&Otilde;ES CORPORAIS</p>
  <p>Art. 19. Ofender a integridade corporal de outrem.</p>
  <p>Bras&iacute;lia, 7 de dezembro de 1940.</p><p>FULANO DE TAL</p>
  </body></html>
  """

  defp stub_page(html) do
    Req.Test.stub(OneConc.HTTP, fn conn ->
      if String.ends_with?(conn.request_path, ":embedContent"),
        do: Plug.Conn.send_resp(conn, 503, ""),
        else: Plug.Conn.send_resp(conn, 200, html)
    end)
  end

  defp stored do
    Repo.all(
      from k in "knowledge_chunks",
        where: k.law_id == "cp",
        select: {k.source_reference, k.is_active, k.content_excerpt}
    )
  end

  describe "leitura da página" do
    test "tira o revogado e as notas, separa os capítulos e ignora artigos citados" do
      assert [homicide, injury] = LawText.chunks(@page, "Código Penal")
      assert homicide.reference == "Código Penal, arts. 12 a 13"
      assert homicide.topic == "Dos Crimes contra a Pessoa — Dos Crimes contra a Vida"

      assert homicide.content == """
             Homicídio simples
             Art. 12. Matar alguém:
             Pena - reclusão, de seis a vinte anos.
             Infanticídio
             Art. 13 - Matar, sob a influência do estado puerperal, o próprio filho.
             Art. 4º de outra lei, citado aqui, não abre um artigo novo.\
             """

      assert injury.content == "Art. 19. Ofender a integridade corporal de outrem."
    end

    test "entende as codificações do Planalto" do
      text = "<p>Art. 1º É punível a omissão — salvo exceção.</p>"

      utf16 =
        <<0xFF, 0xFE>> <> :unicode.characters_to_binary(text, :utf8, {:utf16, :little}) <> "x"

      latin = for <<c::utf8 <- text>>, into: "", do: if(c == ?—, do: <<0x97>>, else: <<c>>)
      expected = ["Art. 1º É punível a omissão — salvo exceção."]
      for body <- [text, utf16, latin], do: assert(LawText.lines(body) == expected)
    end

    test "artigo longo é dividido repetindo o começo" do
      items = for n <- 1..40, do: "<p>#{n}) #{String.duplicate("palavra ", 12)}</p>"
      chunks = LawText.chunks("<p>Art. 5º Todos são iguais perante a lei:</p>#{items}", "CF")
      assert length(chunks) > 2

      assert Enum.all?(
               chunks,
               &(&1.content =~ "Art. 5º Todos são iguais" and String.length(&1.content) <= 1700)
             )

      assert Enum.all?(chunks, &(&1.reference == "CF, art. 5º"))
    end
  end

  test "toda disciplina citada na lista de leis existe no catálogo, e não há lei repetida" do
    names = MapSet.new(Blueprints.all_subjects(), & &1.name)
    for law <- Laws.all(), name <- law.subjects, do: assert(name in names, name)
    for law <- Laws.all(), {_range, name} <- law[:extra] || [], do: assert(name in names, name)
    ids = Enum.map(Laws.all(), & &1.id)
    assert ids == Enum.uniq(ids)
  end

  test "atualiza a lei: entra o novo, sai o que mudou e volta se o texto voltar" do
    html = @page
    stub_page(html)
    assert {:ok, %{new: 2, retired: 0}} = "cp" |> Laws.fetch() |> Laws.sync()
    assert {:ok, %{new: 0, retired: 0}} = "cp" |> Laws.fetch() |> Laws.sync()

    stub_page(String.replace(html, "seis a vinte", "oito a vinte"))
    assert {:ok, %{new: 1, retired: 1}} = "cp" |> Laws.fetch() |> Laws.sync()
    refute Enum.any?(stored(), fn {_, active, text} -> active and text =~ "seis a vinte" end)

    stub_page(html)
    assert {:ok, %{new: 0, retired: 1, restored: 1}} = "cp" |> Laws.fetch() |> Laws.sync()
  end

  test "página de erro não apaga a lei" do
    stub_page(@page)
    assert :ok = perform_job(SyncLaws, %{law: "cp"})
    before = stored()
    stub_page("<html><p>Página em manutenção</p></html>")
    assert {:error, _reason} = perform_job(SyncLaws, %{law: "cp"})
    assert stored() == before
  end

  test "todo dia entram na fila as leis que faltam" do
    assert :ok = perform_job(SyncLaws, %{})
    # Todas as leis e as teses do STJ.
    assert length(all_enqueued(worker: SyncLaws)) == length(Laws.all()) + 1
  end

  @stj_page ~s(<a href="/dataset/x/resource/1/download/temas.csv">) <>
              ~s(<a href="https://dadosabertos.web.stj.jus.br/dataset/x/resource/2/download/temas.csv">)
  @stj_header "tipoPrecedente,numeroPrecedente,dataJulgamento,situacao,informacoesComplementares," <>
                "questaoSubmetidaAJulgamento,teseFirmada,anotacoesNUGEPNAC,orgaoJulgador,Assuntos"

  # O arquivo atual é o primeiro da página; o segundo é uma cópia antiga.
  defp head_stj(conn) do
    date = if conn.request_path =~ "/1/", do: "Thu, 31 Dec 2026", else: "Fri, 13 Nov 2026"

    conn
    |> Plug.Conn.put_resp_header("last-modified", date <> " 17:52:23 GMT")
    |> Plug.Conn.send_resp(200, "")
  end

  defp stub_stj(rows) do
    Req.Test.stub(OneConc.HTTP, fn conn ->
      case conn.request_path do
        "/dataset/precedentes-qualificados" ->
          Plug.Conn.send_resp(conn, 200, @stj_page)

        "/dataset/x/resource/" <> _ when conn.method == "HEAD" ->
          head_stj(conn)

        "/dataset/x/resource/1/download/temas.csv" ->
          Plug.Conn.send_resp(conn, 200, "\uFEFF" <> Enum.join([@stj_header | rows], "\n"))
      end
    end)
  end

  test "teses do STJ: só as firmes entram, e a atualização só grava o que mudou" do
    Application.put_env(:one_conc, :stj_crawl_delay, 0)
    on_exit(fn -> Application.delete_env(:one_conc, :stj_crawl_delay) end)

    firm =
      ~s(Tema,10,2020-05-01,Trânsito em Julgado,,"Cabe ""remição"", ou não?\nDúvida.",É cabível a remição.,,S3,"7791- Pena Privativa de Liberdade, 287- DIREITO PENAL")

    stub_stj([
      firm,
      ~s(Tema,11,2019-01-01,Cancelado,,Q,Tese cancelada.,,S1,10- DIREITO TRIBUTÁRIO),
      ~s(Tema,12,2019-01-01,Trânsito em Julgado,,Q,Tese velha.,Entendimento superado pelo STF.,S1,),
      ~s(Tema,13,,Afetado,,Ainda em aberto?,,,S2,),
      ~s(IAC,1,2021-01-01,Acórdão Publicado,,Q,Tese do IAC.,,S2,)
    ])

    assert :ok = perform_job(SyncLaws, %{source: "stj"})

    rows =
      Repo.all(
        from k in "knowledge_chunks",
          where: k.is_active,
          order_by: k.source_reference,
          select: map(k, [:source_reference, :subject_tag, :topic_tag, :content_excerpt])
      )

    assert [%{source_reference: "STJ, IAC 1", subject_tag: "Direito Civil e CPC"}, tema] = rows
    assert tema.source_reference == "STJ, Tema Repetitivo 10"
    assert tema.subject_tag == "Direito Penal / Direito Penal e Processual Penal"
    assert tema.topic_tag == "Pena Privativa de Liberdade"
    assert tema.content_excerpt =~ ~s[(julgado em 2020)]
    assert tema.content_excerpt =~ ~s(Cabe "remição", ou não? Dúvida.)

    # Uma tese nova entra; as que já estavam não são gravadas de novo.
    stub_stj([
      firm,
      ~s(IAC,1,2021-01-01,Acórdão Publicado,,Q,Tese do IAC.,,S2,),
      ~s(Tema,14,2026-01-01,Mérito Julgado,,Q,Tese nova.,,CE,)
    ])

    assert {:ok, %{new: 1, retired: 0, total: 3}} = Precedents.sync()

    # Arquivo em outro formato não apaga nada.
    Req.Test.stub(OneConc.HTTP, fn conn ->
      cond do
        conn.method == "HEAD" -> head_stj(conn)
        conn.request_path =~ "download" -> Plug.Conn.send_resp(conn, 200, "a,b\n1,2")
        true -> Plug.Conn.send_resp(conn, 200, @stj_page)
      end
    end)

    assert {:error, _} = Precedents.sync()
    assert Repo.aggregate(from(k in "knowledge_chunks", where: k.is_active), :count) == 3
  end

  test "toda disciplina das teses do STJ existe no catálogo" do
    for name <- Precedents.subject_names(),
        do: assert(Blueprints.subjects_matching(name) != [], name)
  end

  test "reconhece artigos citados e não confunde leis de nome parecido" do
    assert Laws.cited("o que diz o art. 121 do CP?") == {"cp", [121]}
    assert Laws.cited("artigos 312 do Código de Processo Penal") == {"cpp", [312]}
    assert Laws.cited("Artigo 1.024 do código civil") == {"cc", [1024]}
    assert Laws.cited("art. 33 da Lei 11.343") == {"drogas", [33]}
    assert Laws.cited("o que é homicídio?") == nil
    assert Laws.cited("fale do código penal") == nil
  end

  test "a lei é achada pelo artigo ou pelas palavras, mas não vira card nem lota a biblioteca" do
    stub_page(@page)
    {:ok, _} = "cp" |> Laws.fetch() |> Laws.sync()

    assert [%{source_reference: "Código Penal, art. 19"} | _] =
             Knowledge.search("", "o que diz o art. 19 do CP", 3)

    assert [%{content_excerpt: text} | _] =
             Knowledge.search("", "influência do estado puerperal", 3)

    assert text =~ "Infanticídio"

    # Palavras comuns da pergunta não escondem a que importa.
    for n <- 1..8 do
      Repo.insert_all("knowledge_chunks", [
        %{
          subject_tag: "Outra",
          topic_tag: "Outro",
          source_reference: "Norma #{n}",
          content_excerpt: "Quem pode pedir o registro #{n}."
        }
      ])
    end

    assert [%{content_excerpt: text} | _] =
             Knowledge.search("", "quem pode pedir puerperal", 3)

    assert text =~ "Infanticídio"
    assert Knowledge.search("", "receita de bolo de cenoura", 3) == []

    # Com o vetor da pergunta, o trecho que ainda não tem o seu continua valendo pelas palavras.
    vector = [1.0 | List.duplicate(0.0, 767)]
    Req.Test.stub(OneConc.HTTP, &Req.Test.json(&1, %{embedding: %{values: vector}}))
    assert [%{content_excerpt: ^text} | _] = Knowledge.search("", "quem pode pedir puerperal", 3)
    assert Knowledge.search("", "receita de bolo de cenoura", 3) == []
    assert Cards.sync_library() == 0
    assert Knowledge.list_for_area("direito") == []
  end

  test "os vetores são calculados aos poucos, dentro do limite do dia" do
    stub_page(@page)
    {:ok, _} = "cp" |> Laws.fetch() |> Laws.sync()
    vector = [1.0 | List.duplicate(0.0, 767)]
    Req.Test.stub(OneConc.HTTP, &Req.Test.json(&1, %{embedding: %{values: vector}}))
    limits = Application.fetch_env!(:one_conc, :library_embeddings)
    on_exit(fn -> Application.put_env(:one_conc, :library_embeddings, limits) end)
    Application.put_env(:one_conc, :library_embeddings, %{batch: 10, daily: 1})

    filled = fn -> Repo.one(from k in "knowledge_chunks", select: count(k.embedded_at)) end
    perform_job(EmbedLibrary, %{})
    perform_job(EmbedLibrary, %{})
    assert filled.() == 1
    Application.put_env(:one_conc, :library_embeddings, %{batch: 10, daily: 10})
    perform_job(EmbedLibrary, %{})
    assert filled.() == 2
  end
end
