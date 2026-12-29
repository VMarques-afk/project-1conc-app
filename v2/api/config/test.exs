import Config

config :one_conc, OneConc.Repo,
  url:
    System.get_env("TEST_DATABASE_URL", "ecto://postgres:postgres@localhost:5432/one_conc_test"),
  pool: Ecto.Adapters.SQL.Sandbox

config :one_conc, OneConcWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  secret_key_base: String.duplicate("t", 64),
  server: false

config :one_conc, Oban, testing: :manual

config :one_conc,
  supabase_url: "https://teste.supabase.co",
  supabase_jwt_secret: "segredo-apenas-de-teste-com-mais-de-32-bytes",
  tutor_enabled: true,
  news_delay_ms: 0,
  ai_overload_wait: 0,
  gemini_api_key: "chave-de-teste",
  cors_origins: ["http://localhost:5173"],
  req_options: [plug: {Req.Test, OneConc.HTTP}, retry: false]

config :logger, level: :warning
config :phoenix, :plug_init_mode, :runtime
