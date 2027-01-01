defmodule OneConc.HTTP do
  @moduledoc """
  Ponto único de criação de clientes HTTP (os testes trocam o transporte aqui). Cada busca fora do
  banco fica registrada com o site consultado, para o painel do administrador.
  """
  require Logger

  # A IA já é registrada em `ai_usage_events`, com tokens e finalidade.
  @ai_host "generativelanguage.googleapis.com"

  def new(opts) do
    [retry: :transient, max_retries: 2, receive_timeout: 20_000]
    |> Keyword.merge(opts)
    |> Req.new()
    |> Req.merge(Application.fetch_env!(:one_conc, :req_options))
    |> Req.Request.append_response_steps(record: &record/1)
    |> Req.Request.append_error_steps(record: &record/1)
  end

  defp record({%{url: %{host: host}} = request, result}) do
    if is_binary(host) and host != @ai_host, do: save(host, result)
    {request, result}
  end

  # Falhar em registrar nunca pode derrubar a busca.
  defp save(host, result) do
    OneConc.Repo.insert_all("external_calls", [
      %{
        host: host,
        ok: match?(%Req.Response{status: status} when status < 400, result),
        bytes: bytes(result),
        inserted_at: NaiveDateTime.utc_now()
      }
    ])
  rescue
    error -> Logger.debug("Busca externa sem registro: #{Exception.message(error)}")
  end

  defp bytes(%Req.Response{body: body}) when is_binary(body), do: byte_size(body)

  defp bytes(%Req.Response{body: body}) when is_map(body),
    do: body |> Jason.encode!() |> byte_size()

  defp bytes(_other), do: 0
end
