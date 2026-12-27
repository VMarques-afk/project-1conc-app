defmodule OneConcWeb.Endpoint do
  use Phoenix.Endpoint, otp_app: :one_conc

  plug Plug.RequestId
  plug Plug.Telemetry, event_prefix: [:phoenix, :endpoint], log: {__MODULE__, :log_level, []}

  plug CORSPlug,
    origin: &__MODULE__.cors_origins/0,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    headers: ["Authorization", "Content-Type"],
    credentials: false

  plug Plug.Parsers,
    parsers: [:json],
    pass: ["application/json"],
    # Comporta a foto da redação (até ~5 MB) em base64.
    length: 8_000_000,
    json_decoder: Phoenix.json_library()

  plug OneConcWeb.Router

  def cors_origins, do: Application.fetch_env!(:one_conc, :cors_origins)

  # A verificação de saúde roda a cada poucos segundos e poluiria o log.
  def log_level(%{path_info: ["health" | _]}), do: false
  def log_level(_conn), do: :info
end
