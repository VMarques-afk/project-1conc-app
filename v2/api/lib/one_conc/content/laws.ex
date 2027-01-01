defmodule OneConc.Content.Laws do
  @moduledoc """
  Leis oficiais que o acervo acompanha, copiadas do Planalto.

  A ordem é a de prioridade: primeiro as cobradas em concursos policiais e as comuns a
  quase todos os editais. Os nomes de disciplina são os do catálogo.
  """
  import Ecto.Query
  alias OneConc.Content.LawText
  alias OneConc.{HTTP, Repo}

  @base "https://www.planalto.gov.br/ccivil_03/"
  @penal ["Direito Penal", "Direito Penal e Processual Penal"]
  @process ["Direito Processual Penal", "Direito Penal e Processual Penal"]
  @special ["Direito Penal e Processual Penal"]
  @admin ["Direito Administrativo", "Direito Constitucional e Administrativo"]
  @civil ["Direito Civil e CPC"]

  @laws [
    %{
      id: "cf",
      name: "Constituição Federal",
      alias: ~r/\bCF\b|CRFB|constitui[çc][ãa]o/iu,
      path: "constituicao/constituicao.htm",
      subjects: ["Direito Constitucional", "Direito Constitucional e Administrativo"],
      extra: [
        {7..11, "Direito do Trabalho"},
        {59..69, "Processo Legislativo"},
        {70..75, "Controle Externo e Auditoria"},
        {144..144, "Estatuto das Guardas Municipais"},
        {145..162, "Direito Tributário"},
        {163..169, "Administração Financeira e Orçamentária"},
        {194..204, "Seguridade Social"}
      ]
    },
    %{
      id: "cp",
      name: "Código Penal",
      alias: ~r/\bCP\b|c[óo]digo penal/iu,
      path: "decreto-lei/del2848compilado.htm",
      subjects: @penal
    },
    %{
      id: "cpp",
      name: "Código de Processo Penal",
      alias: ~r/\bCPP\b|processo penal/iu,
      path: "decreto-lei/del3689compilado.htm",
      subjects: @process
    },
    %{
      id: "ctb",
      name: "Código de Trânsito Brasileiro",
      alias: ~r/\bCTB\b|c[óo]digo de tr[âa]nsito|9\.?503/iu,
      path: "leis/l9503compilado.htm",
      subjects: ["Legislação de Trânsito (CTB)"]
    },
    %{
      id: "drogas",
      name: "Lei de Drogas (Lei 11.343/2006)",
      alias: ~r/lei de drogas|11\.?343/iu,
      path: "_ato2004-2006/2006/lei/l11343.htm",
      subjects: @special
    },
    %{
      id: "armas",
      name: "Estatuto do Desarmamento (Lei 10.826/2003)",
      alias: ~r/desarmamento|10\.?826/iu,
      path: "leis/2003/l10.826compilado.htm",
      subjects: @special
    },
    %{
      id: "orgcrim",
      name: "Lei das Organizações Criminosas (Lei 12.850/2013)",
      alias: ~r/organiza[çc][õo]es criminosas|12\.?850/iu,
      path: "_ato2011-2014/2013/lei/l12850.htm",
      subjects: @special
    },
    %{
      id: "abuso",
      name: "Lei de Abuso de Autoridade (Lei 13.869/2019)",
      alias: ~r/abuso de autoridade|13\.?869/iu,
      path: "_ato2019-2022/2019/lei/l13869.htm",
      subjects: @special
    },
    %{
      id: "hediondos",
      name: "Lei dos Crimes Hediondos (Lei 8.072/1990)",
      alias: ~r/crimes hediondos|8\.?072/iu,
      path: "leis/l8072compilada.htm",
      subjects: @special
    },
    %{
      id: "tortura",
      name: "Lei de Tortura (Lei 9.455/1997)",
      alias: ~r/lei (de|da) tortura|9\.?455/iu,
      path: "leis/l9455.htm",
      subjects: @special
    },
    %{
      id: "penha",
      name: "Lei Maria da Penha (Lei 11.340/2006)",
      alias: ~r/maria da penha|11\.?340/iu,
      path: "_ato2004-2006/2006/lei/l11340.htm",
      subjects: @special
    },
    %{
      id: "interceptacao",
      name: "Lei de Interceptação Telefônica (Lei 9.296/1996)",
      alias: ~r/lei (de|da) intercepta[çc][ãa]o|9\.?296/iu,
      path: "leis/l9296.htm",
      subjects: @special
    },
    %{
      id: "temporaria",
      name: "Lei da Prisão Temporária (Lei 7.960/1989)",
      alias: ~r/lei (de|da) pris[ãa]o tempor[áa]ria|7\.?960/iu,
      path: "leis/l7960.htm",
      subjects: @process
    },
    %{
      id: "l12830",
      name: "Lei do Delegado de Polícia (Lei 12.830/2013)",
      alias: ~r/12\.?830/u,
      path: "_ato2011-2014/2013/lei/l12830.htm",
      subjects: @process
    },
    %{
      id: "racismo",
      name: "Lei do Racismo (Lei 7.716/1989)",
      alias: ~r/lei (de|do) racismo|7\.?716/iu,
      path: "leis/l7716.htm",
      subjects: @special
    },
    %{
      id: "lavagem",
      name: "Lei de Lavagem de Dinheiro (Lei 9.613/1998)",
      alias: ~r/lei (de|da) lavagem|9\.?613/iu,
      path: "leis/l9613compilado.htm",
      subjects: ["Conhecimentos Bancários" | @special]
    },
    %{
      id: "lep",
      name: "Lei de Execução Penal (Lei 7.210/1984)",
      alias: ~r/\bLEP\b|execu[çc][ãa]o penal|7\.?210/iu,
      path: "leis/l7210compilado.htm",
      subjects: @special
    },
    %{
      id: "juizados",
      name: "Lei dos Juizados Especiais (Lei 9.099/1995)",
      alias: ~r/juizados especiais|9\.?099/iu,
      path: "leis/l9099.htm",
      subjects: @process
    },
    %{
      id: "ambiental",
      name: "Lei de Crimes Ambientais (Lei 9.605/1998)",
      alias: ~r/crimes ambientais|9\.?605/iu,
      path: "leis/l9605.htm",
      subjects: @special
    },
    %{
      id: "l10446",
      name: "Lei 10.446/2002 (infrações de repercussão interestadual)",
      alias: ~r/10\.?446/u,
      path: "leis/2002/l10446.htm",
      subjects: @process
    },
    %{
      id: "susp",
      name: "Lei do SUSP (Lei 13.675/2018)",
      alias: ~r/\bSUSP\b|13\.?675/iu,
      path: "_ato2015-2018/2018/lei/l13675.htm",
      subjects: ["Direito Constitucional e Administrativo", "Estatuto das Guardas Municipais"]
    },
    %{
      id: "l8112",
      name: "Lei 8.112/1990 (servidores federais)",
      alias: ~r/8\.?112/u,
      path: "leis/l8112compilado.htm",
      subjects: @admin
    },
    %{
      id: "l9784",
      name: "Lei 9.784/1999 (processo administrativo)",
      alias: ~r/9\.?784/u,
      path: "leis/l9784.htm",
      subjects: @admin
    },
    %{
      id: "l8429",
      name: "Lei de Improbidade (Lei 8.429/1992)",
      alias: ~r/lei de improbidade|8\.?429/iu,
      path: "leis/l8429compilada.htm",
      subjects: @admin
    },
    %{
      id: "l14133",
      name: "Lei de Licitações (Lei 14.133/2021)",
      alias: ~r/lei de licita[çc][õo]es|14\.?133/iu,
      path: "_ato2019-2022/2021/lei/l14133.htm",
      subjects: @admin
    },
    %{
      id: "lai",
      name: "Lei de Acesso à Informação (Lei 12.527/2011)",
      alias: ~r/\bLAI\b|acesso [àa] informa[çc][ãa]o|12\.?527/iu,
      path: "_ato2011-2014/2011/lei/l12527.htm",
      subjects: @admin
    },
    %{
      id: "guardas",
      name: "Estatuto das Guardas Municipais (Lei 13.022/2014)",
      alias: ~r/estatuto .*guardas|13\.?022/iu,
      path: "_ato2011-2014/2014/lei/l13022.htm",
      subjects: ["Estatuto das Guardas Municipais"]
    },
    %{
      id: "lgpd",
      name: "LGPD (Lei 13.709/2018)",
      alias: ~r/\bLGPD\b|13\.?709/iu,
      path: "_ato2015-2018/2018/lei/l13709compilado.htm",
      subjects: ["Segurança da Informação", "Tecnologia da Informação e Redes"]
    },
    %{
      id: "marcocivil",
      name: "Marco Civil da Internet (Lei 12.965/2014)",
      alias: ~r/marco civil|12\.?965/iu,
      path: "_ato2011-2014/2014/lei/l12965.htm",
      subjects: ["Segurança da Informação", "Tecnologia da Informação e Redes"]
    },
    %{
      id: "eca",
      name: "Estatuto da Criança e do Adolescente (Lei 8.069/1990)",
      alias: ~r/\bECA\b|crian[çc]a e do adolescente|8\.?069/iu,
      path: "leis/l8069compilado.htm",
      subjects: @special
    },
    %{
      id: "l8213",
      name: "Lei 8.213/1991 (benefícios da Previdência)",
      alias: ~r/8\.?213/u,
      path: "leis/l8213compilado.htm",
      subjects: ["Seguridade Social"]
    },
    %{
      id: "l8212",
      name: "Lei 8.212/1991 (custeio da Seguridade)",
      alias: ~r/8\.?212/u,
      path: "leis/l8212compilado.htm",
      subjects: ["Seguridade Social"]
    },
    %{
      id: "eoab",
      name: "Estatuto da Advocacia (Lei 8.906/1994)",
      alias: ~r/estatuto da (advocacia|oab)|8\.?906/iu,
      path: "leis/l8906.htm",
      subjects: ["Ética Profissional (OAB)"]
    },
    %{
      id: "lrf",
      name: "Lei de Responsabilidade Fiscal (LC 101/2000)",
      alias: ~r/\bLRF\b|responsabilidade fiscal/iu,
      path: "leis/lcp/lcp101.htm",
      subjects: ["Administração Financeira e Orçamentária"]
    },
    %{
      id: "l4320",
      name: "Lei 4.320/1964 (orçamento público)",
      alias: ~r/4\.?320/u,
      path: "leis/l4320compilado.htm",
      subjects: ["Administração Financeira e Orçamentária"]
    },
    %{
      id: "l8443",
      name: "Lei Orgânica do TCU (Lei 8.443/1992)",
      alias: ~r/lei org[âa]nica do tcu|8\.?443/iu,
      path: "leis/l8443.htm",
      subjects: ["Controle Externo e Auditoria"]
    },
    %{
      id: "cdc",
      name: "Código de Defesa do Consumidor",
      alias: ~r/\bCDC\b|defesa do consumidor|8\.?078/iu,
      path: "leis/l8078compilado.htm",
      subjects: ["Vendas e Atendimento Bancário"]
    },
    %{
      id: "l4595",
      name: "Lei do Sistema Financeiro (Lei 4.595/1964)",
      alias: ~r/4\.?595/u,
      path: "leis/l4595.htm",
      subjects: ["Conhecimentos Bancários"]
    },
    %{
      id: "ctn",
      name: "Código Tributário Nacional",
      alias: ~r/\bCTN\b|c[óo]digo tribut[áa]rio/iu,
      path: "leis/l5172compilado.htm",
      subjects: ["Direito Tributário"]
    },
    %{
      id: "clt",
      name: "Consolidação das Leis do Trabalho",
      alias: ~r/\bCLT\b|consolida[çc][ãa]o das leis/iu,
      path: "decreto-lei/del5452compilado.htm",
      # A CLT vem na mesma página do decreto que a aprovou.
      after: "CONSOLIDAÇÃO DAS LEIS DO TRABALHO",
      subjects: ["Direito do Trabalho"]
    },
    %{
      id: "cc",
      name: "Código Civil",
      alias: ~r/c[óo]digo civil/iu,
      path: "leis/2002/l10406compilada.htm",
      subjects: @civil
    },
    %{
      id: "cpc",
      name: "Código de Processo Civil",
      alias: ~r/\bCPC\b|processo civil/iu,
      path: "_ato2015-2018/2015/lei/l13105.htm",
      subjects: @civil
    },
    %{
      id: "l6404",
      name: "Lei das S.A. (Lei 6.404/1976)",
      alias: ~r/lei das s\.?a|6\.?404/iu,
      path: "leis/l6404compilada.htm",
      # Só exercício social, demonstrações contábeis e lucros.
      only: 175..205,
      subjects: ["Contabilidade Geral"]
    },
    %{
      id: "d6759",
      name: "Regulamento Aduaneiro (Decreto 6.759/2009)",
      alias: ~r/regulamento aduaneiro|6\.?759/iu,
      path: "_ato2007-2010/2009/decreto/d6759.htm",
      subjects: ["Legislação Aduaneira"]
    }
  ]

  # Marca os trechos retirados por aqui, que podem voltar se a lei voltar ao texto anterior.
  @retired "Texto atualizado no Planalto"

  def all, do: @laws
  def fetch(id), do: Enum.find(@laws, &(&1.id == id))

  @doc "Artigos citados em uma pergunta, como \"art. 121 do CP\": `[{lei, número}]`."
  def cited(text) do
    # O nome mais específico vence: "Código de Processo Penal" não é o "Código Penal".
    law =
      @laws
      |> Enum.flat_map(fn law ->
        for [{start, size} | _] <- Regex.scan(law.alias, text, return: :index),
            do: {law.id, start, size}
      end)
      |> Enum.min_by(fn {_id, start, size} -> {-size, start} end, fn -> nil end)

    numbers =
      for [_, number] <-
            Regex.scan(~r/\bart(?:igos?|s?\.|s)?\s*(\d{1,2}\.\d{3}|\d{1,4})\b/iu, text),
          do: number |> String.replace(".", "") |> String.to_integer()

    if law && numbers != [], do: {elem(law, 0), Enum.uniq(numbers)}
  end

  @doc "Leis que ainda não têm nenhum trecho no acervo."
  def missing do
    present =
      Repo.all(
        from k in "knowledge_chunks",
          where: not is_nil(k.law_id),
          distinct: true,
          select: k.law_id
      )

    Enum.reject(@laws, &(&1.id in present))
  end

  @doc """
  Baixa a lei e deixa o acervo igual ao texto oficial de hoje: trechos novos entram e os
  que mudaram saem de vigor, levando junto os cards feitos a partir deles.
  """
  def sync(law) do
    with {:ok, html} <- download(law),
         chunks = LawText.chunks(html, law.name, Map.to_list(law)) do
      replace(law.id, for(c <- chunks, do: Map.put(c, :subject_tag, tag(law, c.first))))
    end
  end

  @doc """
  Deixa o acervo de uma fonte igual a `chunks` (`reference`, `content`, `topic` e `subject_tag`):
  só grava o que é novo e só retira o que mudou.
  """
  def replace(id, chunks) do
    chunks = Enum.uniq_by(chunks, &key/1)

    with :ok <- plausible(id, chunks),
         do: Repo.transaction(fn -> store(id, chunks) end)
  end

  defp download(law) do
    # decode_body: o texto chega em Windows-1252 e é convertido depois.
    case HTTP.new(url: @base <> law.path, decode_body: false, receive_timeout: 60_000)
         |> Req.get() do
      {:ok, %{status: 200, body: body}} when is_binary(body) -> {:ok, body}
      {:ok, %{status: status}} -> {:error, "#{law.id}: o Planalto respondeu #{status}"}
      {:error, error} -> {:error, "#{law.id}: #{Exception.message(error)}"}
    end
  end

  # Uma página de erro ou cortada não pode apagar a lei do acervo.
  defp plausible(id, chunks) do
    active =
      Repo.aggregate(
        from(k in "knowledge_chunks", where: k.law_id == ^id and k.is_active),
        :count
      )

    if chunks == [] or length(chunks) < 0.7 * active,
      do: {:error, "#{id}: a página veio com #{length(chunks)} trechos; antes eram #{active}"},
      else: :ok
  end

  defp store(id, chunks) do
    now = DateTime.utc_now()

    stored =
      Repo.all(
        from k in "knowledge_chunks",
          where: k.law_id == ^id,
          select: %{
            id: type(k.id, :binary_id),
            reference: k.source_reference,
            content: k.content_excerpt,
            active: k.is_active,
            retired_by: k.superseded_by_norm
          }
      )

    current = MapSet.new(chunks, &key/1)
    known = MapSet.new(stored, &key/1)

    gone = for row <- stored, row.active, key(row) not in current, do: row.id

    back =
      for row <- stored,
          not row.active,
          row.retired_by == @retired,
          key(row) in current,
          do: row.id

    rows =
      for chunk <- chunks, key(chunk) not in known do
        %{
          law_id: id,
          subject_tag: chunk.subject_tag,
          topic_tag: chunk.topic,
          source_reference: chunk.reference,
          content_excerpt: chunk.content,
          created_at: now,
          last_verified_at: now
        }
      end

    for part <- Enum.chunk_every(rows, 500), do: Repo.insert_all("knowledge_chunks", part)
    set(gone, is_active: false, superseded_by_norm: @retired)
    set(back, is_active: true, superseded_by_norm: nil)

    Repo.update_all(
      from(k in "knowledge_chunks", where: k.law_id == ^id and k.is_active),
      set: [last_verified_at: now]
    )

    %{new: length(rows), retired: length(gone), restored: length(back), total: length(chunks)}
  end

  defp set(ids, changes) do
    Repo.update_all(
      from(k in "knowledge_chunks", where: k.id in type(^ids, {:array, :binary_id})),
      set: changes
    )
  end

  defp key(%{reference: reference, content: content}), do: {reference, content}

  defp tag(law, article) do
    extra = for {range, name} <- law[:extra] || [], article in range, do: name
    Enum.join(law.subjects ++ extra, " / ")
  end
end
