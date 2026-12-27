defmodule OneConc.Workers.LawPulse do
  @moduledoc """
  Consulta as normas federais novas na API aberta do Senado e prepara um rascunho para
  revisão. Diferente da versão antiga, falha de verdade quando algo está errado e nunca
  desativa uma lei sozinho.
  """
  use Oban.Worker, queue: :content, max_attempts: 3
  require Logger
  alias OneConc.{AI, HTTP}
  alias OneConc.Content.Reviews

  @base "https://legis.senado.leg.br/dadosabertos/legislacao"
  @types ~w(EC LCP LEI)
  @batch 8

  @relevant ~r/c[oó]digo|penal|processo|constitui|emenda|tribut|imposto|licita|administrativ|servidor|tr[aâ]nsito|previd|trabalh|consolida|financeir|or[cç]ament|responsabilidade fiscal|seguran[cç]a p[uú]blica|pol[ií]cia|advocacia|lavagem|organiza[cç][aã]o criminosa|improbidade|civil|consumidor|banco central|dados pessoais|digital/iu
  @honorific ~r/institui o dia|inscreve o nome|livro dos her[oó]is|denomina|capital nacional d/iu

  @impl true
  def timeout(_job), do: :timer.minutes(10)

  @impl true
  def perform(_job) do
    if AI.configured?(), do: run(), else: {:error, "GEMINI_API_KEY não configurada"}
  end

  defp run do
    today = Date.utc_today()
    # Em janeiro ainda saem publicações com data do ano anterior.
    years = if today.month == 1, do: [today.year, today.year - 1], else: [today.year]
    results = for year <- years, type <- @types, do: fetch(year, type)
    errors = for {:error, reason} <- results, do: reason

    if length(errors) == length(results) do
      {:error, "Nenhuma consulta ao Senado funcionou: #{inspect(errors)}"}
    else
      known = Reviews.known_ids("lei")

      results
      |> Enum.flat_map(fn
        {:ok, norms} -> norms
        {:error, _reason} -> []
      end)
      |> Enum.reject(&MapSet.member?(known, &1["norma"]))
      |> Enum.sort_by(&published_ms/1, :desc)
      |> Enum.take(@batch)
      |> Enum.map(&draft/1)
      |> summarize(errors)
    end
  end

  defp summarize(drafts, errors) do
    failures = errors ++ for {:error, reason} <- drafts, do: reason

    Logger.info(
      "Pulso legislativo: #{Enum.count(drafts, &(&1 == :ok))} normas na fila de revisão"
    )

    if failures == [], do: :ok, else: {:error, "Pulso incompleto: #{inspect(failures)}"}
  end

  defp fetch(year, type) do
    request =
      HTTP.new(
        url: "#{@base}/lista",
        params: [ano: year, tipo: type],
        headers: [accept: "application/json"]
      )

    case Req.get(request) do
      {:ok, %{status: 200, body: %{"ListaDocumento" => list}}} ->
        {:ok, list |> documents() |> Enum.filter(&relevant?(&1, type))}

      {:ok, %{status: status}} ->
        {:error, "Senado #{type}/#{year}: resposta #{status} inesperada"}

      {:error, error} ->
        {:error, "Senado #{type}/#{year}: #{Exception.message(error)}"}
    end
  end

  defp documents(%{"documentos" => %{"documento" => docs}}), do: List.wrap(docs)
  defp documents(_empty), do: []

  defp relevant?(%{"ementa" => summary, "norma" => id, "normaNome" => _} = _doc, type)
       when is_binary(summary) and is_binary(id),
       do: not (summary =~ @honorific) and (type == "EC" or summary =~ @relevant)

  defp relevant?(_doc, _type), do: false

  defp draft(norm) do
    case AI.json([%{text: prompt(norm)}], temperature: 0.1, purpose: "leis") do
      {:ok, %{"isRelevantForExams" => relevant?} = raw, _model} when is_boolean(relevant?) ->
        Reviews.enqueue!(%{
          kind: "lei",
          external_id: norm["norma"],
          title: norm["normaNome"],
          source_url: official_url(norm),
          # As descartadas ficam registradas para não gastar IA com elas de novo.
          status: if(relevant?, do: "pendente", else: "irrelevante"),
          payload: %{
            "ementa" => norm["ementa"],
            "subject" => raw["subject"],
            "topic" => raw["topic"],
            "topics" => List.wrap(raw["topic"]),
            "keywords" => for(k <- List.wrap(raw["keywords"]), is_binary(k), do: k),
            "summary" => raw["summary"],
            "previousRule" => raw["previousRule"],
            "newRule" => raw["newRule"],
            "content" => raw["content"],
            "publishedAtMs" => published_ms(norm)
          }
        })

        :ok

      {:ok, _unexpected, _model} ->
        {:error, "#{norm["norma"]}: resposta inválida da IA"}

      {:error, reason} ->
        {:error, "#{norm["norma"]}: #{inspect(reason)}"}
    end
  end

  # Página legível do Senado, para quem revisa conferir o texto oficial.
  defp official_url(%{"id" => id}) when is_binary(id),
    do: "https://legis.senado.leg.br/norma/#{id}"

  defp official_url(_norm), do: nil

  defp published_ms(%{"dataassinatura" => date}) when is_binary(date) do
    with [day, month, year] <- String.split(date, "/"),
         {:ok, parsed} <- Date.from_iso8601("#{year}-#{month}-#{day}") do
      parsed |> DateTime.new!(~T[12:00:00]) |> DateTime.to_unix(:millisecond)
    else
      _invalid -> System.system_time(:millisecond)
    end
  end

  defp published_ms(_norm), do: System.system_time(:millisecond)

  defp prompt(norm) do
    """
    Você prepara um RASCUNHO para revisão humana sobre uma norma federal brasileira.
    Norma: #{norm["normaNome"]}
    Ementa oficial: #{norm["ementa"]}

    Você só tem a ementa. Não afirme detalhes que ela não informa: onde faltar, escreva
    "[CONFERIR NO TEXTO OFICIAL]". Diga se a norma altera conteúdo cobrado em concursos.
    Responda só com este JSON:
    {"isRelevantForExams":true,"subject":"Direito Penal","topic":"...","keywords":["..."],
     "summary":"1 a 2 frases","previousRule":"...","newRule":"...","content":"texto para o acervo"}
    """
  end
end
