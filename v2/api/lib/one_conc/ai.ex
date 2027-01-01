defmodule OneConc.AI do
  @moduledoc """
  Único caminho até o Gemini. A chave vai no cabeçalho (nunca na URL), e uma falha
  temporária tenta o próximo modelo. Os prompts são montados só no servidor.
  """
  require Logger
  alias OneConc.AI.Spend

  @base "https://generativelanguage.googleapis.com/v1beta/models"

  def configured?, do: is_binary(Application.get_env(:one_conc, :gemini_api_key))

  @doc """
  Modelos que podem conferir um conteúdo: nunca o que o escreveu, porque ele tende a repetir o
  próprio engano. É melhor não conferir agora do que conferir a si mesmo.
  """
  def verifiers(writers),
    do: Application.fetch_env!(:one_conc, :ai_verifier_models) -- List.wrap(writers)

  @doc "Pede uma resposta em JSON. Devolve `{:ok, dados, modelo}`."
  def json(parts, opts \\ []) do
    with {:ok, text, model} <- generate(parts, Keyword.put(opts, :mime, "application/json")),
         {:ok, data} <- decode(text) do
      {:ok, data, model}
    end
  end

  def text(parts, opts \\ []), do: generate(parts, Keyword.put(opts, :mime, "text/plain"))

  @doc "Vetor de 768 dimensões, no formato textual do pgvector."
  def embed(text, meta \\ []) do
    model = Application.fetch_env!(:one_conc, :ai_embedding_model)

    body = %{
      model: "models/#{model}",
      content: %{parts: [%{text: String.slice(text, 0, 2500)}]},
      outputDimensionality: 768
    }

    case post(model, "embedContent", body, 8_000, Keyword.put_new(meta, :purpose, "busca")) do
      {:ok, %{"embedding" => %{"values" => values}}} when length(values) == 768 ->
        {:ok, "[" <> Enum.map_join(values, ",", &to_string/1) <> "]"}

      {:ok, _unexpected} ->
        {:error, :invalid_ai_response}

      error ->
        error
    end
  end

  defp generate(parts, opts) do
    models = Keyword.get(opts, :models) || Application.fetch_env!(:one_conc, :ai_models)

    body =
      %{
        contents: [%{role: "user", parts: parts}],
        generationConfig: %{
          temperature: Keyword.get(opts, :temperature, 0.4),
          responseMimeType: Keyword.fetch!(opts, :mime),
          # No nível padrão, uma única questão passa de 50 segundos.
          thinkingConfig: %{thinkingLevel: Keyword.get(opts, :thinking, "low")}
        }
      }
      |> put_schema(opts[:schema])
      |> put_system(opts[:system])

    try_patiently(models, body, opts, Keyword.get(opts, :patience, 0))
  end

  # Trabalho em segundo plano pode esperar a sobrecarga passar (`patience`: novas rodadas).
  defp try_patiently(models, body, opts, rounds) do
    case try_models(models, body, opts, {:error, :ai_unavailable}) do
      {:error, :ai_unavailable} when rounds > 0 ->
        Process.sleep(Application.fetch_env!(:one_conc, :ai_overload_wait))
        try_patiently(models, body, opts, rounds - 1)

      result ->
        result
    end
  end

  # Sem o formato obrigatório, boa parte das listas longas volta com JSON quebrado.
  defp put_schema(body, nil), do: body
  defp put_schema(body, schema), do: put_in(body, [:generationConfig, :responseSchema], schema)

  @doc """
  Formato `{"nome": [itens]}` para a opção `schema`. Cada campo é `:string`, `:integer`,
  `:boolean`, `{:enum, valores}` ou `{:list, tipo}`, e todos são obrigatórios.
  """
  def list_schema(name, fields), do: schema(%{name => {:list, fields}})

  @doc "Como `list_schema/2`, para um objeto com vários campos."
  def schema(fields) when is_map(fields), do: schema_type(fields)

  defp schema_type(fields) when is_map(fields) do
    %{
      type: "OBJECT",
      properties: Map.new(fields, fn {key, type} -> {key, schema_type(type)} end),
      required: Map.keys(fields)
    }
  end

  defp schema_type({:list, type}), do: %{type: "ARRAY", items: schema_type(type)}
  defp schema_type({:enum, values}), do: %{type: "STRING", enum: values}
  defp schema_type(type), do: %{type: type |> to_string() |> String.upcase()}

  defp put_system(body, nil), do: body
  defp put_system(body, text), do: Map.put(body, :systemInstruction, %{parts: [%{text: text}]})

  defp try_models([], _body, _opts, last_error), do: last_error

  defp try_models([model | rest], body, opts, _last_error) do
    timeout = Keyword.get(opts, :timeout, 45_000)

    with {:ok, data} <- post(model, "generateContent", body, timeout, opts),
         {:ok, text} <- extract_text(data) do
      {:ok, text, model}
    else
      # Configuração ausente ou recusada não melhora trocando de modelo.
      {:error, reason} when reason in [:ai_not_configured, :ai_rejected] -> {:error, reason}
      {:error, reason} -> try_models(rest, body, opts, {:error, reason})
    end
  end

  # `meta` diz quem pediu e para quê (`:agent_id` e `:purpose`), para o controle de gasto.
  defp post(model, action, body, timeout, meta) do
    case Application.get_env(:one_conc, :gemini_api_key) do
      nil ->
        {:error, :ai_not_configured}

      key ->
        result =
          [
            url: "#{@base}/#{model}:#{action}",
            headers: [{"x-goog-api-key", key}],
            json: body,
            receive_timeout: timeout,
            retry: false
          ]
          |> OneConc.HTTP.new()
          |> Req.post()
          |> handle_response(model)

        case result do
          {:ok, data} -> Spend.record(model, meta, data["usageMetadata"] || %{}, true)
          _error -> Spend.record(model, meta, %{}, false)
        end

        result
    end
  end

  defp handle_response({:ok, %{status: 200, body: body}}, _model) when is_map(body),
    do: {:ok, body}

  defp handle_response({:ok, %{status: status, body: body}}, model) do
    remember_refusal(status, body)
    Logger.warning("Gemini respondeu #{status} em #{model}")
    if status in [400, 401, 403], do: {:error, :ai_rejected}, else: {:error, :ai_unavailable}
  end

  defp handle_response({:error, error}, model) do
    Logger.warning("Falha de rede no Gemini (#{model}): #{Exception.message(error)}")
    {:error, :ai_unavailable}
  end

  @doc "Última recusa do Google desde que a API ligou: `%{at: hora, reason: motivo}` ou `nil`."
  def last_refusal, do: Application.get_env(:one_conc, :ai_last_refusal)

  # O teto mensal do projeto no Google chega como um 429 comum, mas não passa com o tempo.
  defp remember_refusal(status, body) do
    message = if is_map(body), do: to_string(get_in(body, ["error", "message"])), else: ""

    reason =
      cond do
        message =~ "spending cap" -> "teto_mensal"
        status == 429 -> "limite"
        status in [400, 401, 403] -> "recusado"
        true -> "instavel"
      end

    Application.put_env(:one_conc, :ai_last_refusal, %{at: DateTime.utc_now(), reason: reason})
  end

  defp extract_text(%{"candidates" => [%{"content" => %{"parts" => parts}} | _]}) do
    case Enum.map_join(parts, "", &Map.get(&1, "text", "")) |> String.trim() do
      "" -> {:error, :invalid_ai_response}
      text -> {:ok, text}
    end
  end

  defp extract_text(data) do
    reason =
      case data do
        %{"candidates" => [%{"finishReason" => reason} | _]} -> reason
        _blocked -> Map.get(data, "promptFeedback")
      end

    Logger.warning("Resposta da IA sem texto: #{inspect(reason)}")
    {:error, :invalid_ai_response}
  end

  defp decode(text) do
    text
    |> String.replace(~r/\A```(?:json)?\s*|\s*```\z/, "")
    |> Jason.decode()
    |> case do
      {:ok, data} ->
        {:ok, data}

      {:error, _invalid} ->
        Logger.warning(
          "JSON inválido da IA, terminando em: #{inspect(String.slice(text, -80, 80))}"
        )

        {:error, :invalid_ai_response}
    end
  end
end
