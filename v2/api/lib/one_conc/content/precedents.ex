defmodule OneConc.Content.Precedents do
  @moduledoc """
  Teses que o STJ firmou nos precedentes qualificados (temas repetitivos, IAC e PUIL), do Portal
  de Dados Abertos do tribunal. Licença Creative Commons Atribuição: uso livre, citando a fonte.

  Não usa IA. Ficam no acervo como as leis: a cada conferência só entra o que é novo, e sai o que
  foi cancelado ou revisto.
  """
  alias OneConc.Content.Laws
  alias OneConc.HTTP

  @id "stj-temas"
  @site "https://dadosabertos.web.stj.jus.br"
  @page @site <> "/dataset/precedentes-qualificados"

  # Só o que está decidido. Tese cancelada, revista ou à espera do STF ensinaria errado.
  @settled ["Trânsito em Julgado", "Acórdão Publicado", "Mérito Julgado"]
  @doubtful ~r/cancelad|superad|revisad|revis[ãa]o de tese|readequa|overruling/iu

  # Os nomes de disciplina são os do catálogo. Uma tese pode servir a mais de uma.
  @subjects [
    {"DIREITO PROCESSUAL PENAL", "Direito Processual Penal / Direito Penal e Processual Penal"},
    {"DIREITO PENAL", "Direito Penal / Direito Penal e Processual Penal"},
    {"DIREITO TRIBUTÁRIO", "Direito Tributário"},
    {"DIREITO PREVIDENCIÁRIO", "Seguridade Social"},
    {"DIREITO DO CONSUMIDOR", "Direito Civil e CPC / Vendas e Atendimento Bancário"},
    {"DIREITO ADMINISTRATIVO",
     "Direito Administrativo / Direito Constitucional e Administrativo"},
    {"DIREITO CIVIL", "Direito Civil e CPC"},
    {"DIREITO PROCESSUAL CIVIL", "Direito Civil e CPC"}
  ]
  @by_court %{
    "S1" => "Direito Administrativo / Direito Constitucional e Administrativo",
    "S2" => "Direito Civil e CPC",
    "S3" => "Direito Penal / Direito Penal e Processual Penal",
    "CE" => "Direito Civil e CPC"
  }

  def id, do: @id

  @doc "Disciplinas usadas nas etiquetas das teses."
  def subject_names do
    (Enum.map(@subjects, &elem(&1, 1)) ++ Map.values(@by_court))
    |> Enum.flat_map(&String.split(&1, " / "))
    |> Enum.uniq()
  end

  def sync do
    with {:ok, html} <- get(@page),
         {:ok, url} <- newest_file(html),
         :ok <- pause(),
         {:ok, csv} <- get(url),
         {:ok, rows} <- parse(csv) do
      Laws.replace(@id, rows |> Enum.filter(&settled?/1) |> newest() |> Enum.flat_map(&chunk/1))
    end
  end

  defp get(url) do
    case Req.get(HTTP.new(url: url, decode_body: false, receive_timeout: 60_000)) do
      {:ok, %{status: 200, body: body}} when is_binary(body) -> {:ok, body}
      {:ok, %{status: status}} -> {:error, "#{@id}: o STJ respondeu #{status}"}
      {:error, error} -> {:error, "#{@id}: #{Exception.message(error)}"}
    end
  end

  # Intervalo que o robots.txt do portal pede entre um acesso e outro.
  defp pause, do: Process.sleep(Application.get_env(:one_conc, :stj_crawl_delay, 10_000))

  # O portal mantém cópias antigas com o mesmo nome e em qualquer ordem: vale a data do arquivo.
  defp newest_file(html) do
    ~r{href="(?:https://dadosabertos\.web\.stj\.jus\.br)?(/dataset/[^"]+/download/temas[^"/]*\.csv)"}i
    |> Regex.scan(html, capture: :all_but_first)
    |> Enum.uniq()
    |> Enum.map(fn [path] ->
      pause()
      {modified_at(@site <> path), @site <> path}
    end)
    |> Enum.reject(fn {date, _url} -> is_nil(date) end)
    |> Enum.max(fn -> nil end)
    |> case do
      {_date, url} -> {:ok, url}
      nil -> {:error, "#{@id}: a página do STJ não traz o arquivo de temas com data"}
    end
  end

  @months ~w(Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec)

  # "Thu, 31 Dec 2026 17:52:23 GMT" vira {2026, 12, 31, "17:52:23"}, que se compara em ordem.
  defp modified_at(url) do
    with {:ok, %{status: 200} = response} <- Req.head(HTTP.new(url: url)),
         [value | _] <- Req.Response.get_header(response, "last-modified"),
         [_, day, month, year, time] <-
           Regex.run(~r/(\d{2}) (\w{3}) (\d{4}) (\d{2}:\d{2}:\d{2})/, value),
         index when is_integer(index) <- Enum.find_index(@months, &(&1 == month)) do
      {String.to_integer(year), index + 1, String.to_integer(day), time}
    else
      _unknown -> nil
    end
  end

  @columns ~w(tipoPrecedente numeroPrecedente dataJulgamento situacao informacoesComplementares
              questaoSubmetidaAJulgamento teseFirmada anotacoesNUGEPNAC orgaoJulgador Assuntos)

  defp parse(csv) do
    csv = String.replace_prefix(csv, "\uFEFF", "")

    with true <- String.valid?(csv),
         [header | rows] <- csv_rows(csv),
         [] <- @columns -- header do
      {:ok, for(row <- rows, length(row) == length(header), do: Map.new(Enum.zip(header, row)))}
    else
      _changed -> {:error, "#{@id}: o formato do arquivo do STJ mudou"}
    end
  end

  # Campos entre aspas trazem vírgulas e quebras de linha; aspas internas vêm dobradas.
  defp csv_rows(csv) do
    ~r/(?:"([^"]*+(?:""[^"]*+)*+)"|([^",\r\n]*+))(,|\r?\n|\z)/
    |> Regex.scan(csv, capture: :all_but_first)
    |> Enum.reduce({[], []}, fn [quoted, plain, separator], {rows, row} ->
      value = if quoted != "", do: String.replace(quoted, ~s(""), ~s(")), else: plain
      row = [value | row]
      if separator == ",", do: {rows, row}, else: {[Enum.reverse(row) | rows], []}
    end)
    |> elem(0)
    |> Enum.reverse()
  end

  defp settled?(row) do
    notes = row["informacoesComplementares"] <> " " <> row["anotacoesNUGEPNAC"]

    row["situacao"] in @settled and String.trim(row["teseFirmada"]) != "" and
      row["tipoPrecedente"] in ["Tema", "", "IAC", "PUIL"] and not (notes =~ @doubtful)
  end

  # O mesmo tema pode aparecer duas vezes: vale o julgamento mais recente.
  defp newest(rows) do
    rows
    |> Enum.sort_by(& &1["dataJulgamento"])
    |> Map.new(&{reference(&1), &1})
    |> Map.values()
  end

  defp chunk(row) do
    year = String.slice(row["dataJulgamento"], 0, 4)
    judged = if year =~ ~r/^(19|20)\d\d$/, do: " (julgado em #{year})", else: ""

    content =
      "#{reference(row)}#{judged}.\nQuestão: #{tidy(row["questaoSubmetidaAJulgamento"])}\n" <>
        "Tese firmada: #{tidy(row["teseFirmada"])}"

    # Acima disso são tabelas de índices e regras de transição, que não servem ao estudo.
    if String.length(content) <= 4000,
      do: [
        %{
          reference: reference(row),
          content: content,
          topic: topic(row["Assuntos"]),
          subject_tag: subjects(row)
        }
      ],
      else: []
  end

  defp reference(%{"tipoPrecedente" => type, "numeroPrecedente" => number}) do
    case type do
      "IAC" -> "STJ, IAC #{number}"
      "PUIL" -> "STJ, PUIL #{number}"
      _tema -> "STJ, Tema Repetitivo #{number}"
    end
  end

  defp subjects(%{"Assuntos" => text, "orgaoJulgador" => court}) do
    names = for {branch, names} <- @subjects, String.contains?(text, branch), do: names

    # A Terceira Seção já julgou previdência e servidores: o assunto vale mais que o órgão.
    case names do
      [] -> Map.get(@by_court, court, "Direito Civil e CPC")
      names -> names |> Enum.flat_map(&String.split(&1, " / ")) |> Enum.uniq() |> Enum.join(" / ")
    end
  end

  # "7791- Pena Privativa de Liberdade, 287- DIREITO PENAL" vira "Pena Privativa de Liberdade".
  defp topic(text) do
    names =
      text
      |> String.split(~r/(^|,\s*)\d+-\s*/, trim: true)
      |> Enum.map(&String.trim/1)
      |> Enum.reject(&(&1 == ""))

    Enum.find(names, List.first(names) || "Jurisprudência do STJ", &(not (&1 =~ ~r/^DIREITO /)))
    |> String.slice(0, 120)
  end

  defp tidy(text), do: text |> String.replace(~r/[\s\x{00A0}]+/u, " ") |> String.trim()
end
