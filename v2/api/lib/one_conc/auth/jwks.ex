defmodule OneConc.Auth.Jwks do
  @moduledoc "Cache das chaves públicas do Supabase Auth, renovado quando surge uma chave nova."
  use GenServer
  require Logger

  @min_refresh_ms 60_000

  def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  def fetch_key(kid) do
    case :ets.lookup(__MODULE__, kid) do
      [{^kid, key}] -> {:ok, key}
      [] -> GenServer.call(__MODULE__, {:refresh, kid}, 15_000)
    end
  end

  @impl true
  def init(_arg) do
    :ets.new(__MODULE__, [:named_table, :protected, read_concurrency: true])
    {:ok, %{last_refresh: nil}}
  end

  @impl true
  def handle_call({:refresh, kid}, _from, state) do
    now = System.monotonic_time(:millisecond)

    # Limita as buscas: um token com `kid` inventado não pode gerar tráfego sem fim.
    state =
      if is_nil(state.last_refresh) or now - state.last_refresh > @min_refresh_ms do
        refresh()
        %{state | last_refresh: now}
      else
        state
      end

    case :ets.lookup(__MODULE__, kid) do
      [{^kid, key}] -> {:reply, {:ok, key}, state}
      [] -> {:reply, :error, state}
    end
  end

  defp refresh do
    url = Application.fetch_env!(:one_conc, :supabase_url) <> "/auth/v1/.well-known/jwks.json"

    case Req.get(OneConc.HTTP.new(url: url, receive_timeout: 5_000, max_retries: 1)) do
      {:ok, %{status: 200, body: %{"keys" => keys}}} ->
        for %{"kid" => kid} = key <- keys,
            do: :ets.insert(__MODULE__, {kid, JOSE.JWK.from_map(key)})

      other ->
        Logger.error(
          "Não foi possível buscar as chaves do Supabase Auth: #{inspect(other, limit: 5)}"
        )
    end
  end
end
