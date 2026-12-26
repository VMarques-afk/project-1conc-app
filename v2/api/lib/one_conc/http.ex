defmodule OneConc.HTTP do
  @moduledoc "Ponto único de criação de clientes HTTP (os testes trocam o transporte aqui)."

  def new(opts) do
    [retry: :transient, max_retries: 2, receive_timeout: 20_000]
    |> Keyword.merge(opts)
    |> Req.new()
    |> Req.merge(Application.fetch_env!(:one_conc, :req_options))
  end
end
