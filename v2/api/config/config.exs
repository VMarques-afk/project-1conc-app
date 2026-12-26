import Config

config :one_conc,
  ecto_repos: [OneConc.Repo],
  # Limites diários por aluno (proteção de custo da IA).
  ai_daily_limits: %{tutor: 60, exam: 20, essay: 12},
  ai_models: ["gemini-3.8-flash", "gemini-3-flash", "gemini-3.8-flash-lite"],
  # A conferência começa por outro modelo, para não repetir o viés de quem elaborou.
  ai_verifier_models: ["gemini-3-flash", "gemini-3.8-flash"],
  ai_embedding_model: "gemini-embedding-001",
  req_options: []

config :one_conc, OneConc.Repo,
  migration_timestamps: [type: :utc_datetime_usec],
  parameters: [search_path: "public,extensions"]

config :one_conc, OneConcWeb.Endpoint,
  adapter: Bandit.PhoenixAdapter,
  render_errors: [formats: [json: OneConcWeb.ErrorJSON], layout: false],
  server: true

config :one_conc, Oban,
  repo: OneConc.Repo,
  queues: [exams: 5, content: 1, maintenance: 1],
  plugins: [
    {Oban.Plugins.Pruner, max_age: 60 * 60 * 24 * 14},
    {Oban.Plugins.Lifeline, rescue_after: :timer.minutes(15)},
    {Oban.Plugins.Cron,
     crontab: [
       {"* * * * *", OneConc.Workers.ExpireAttempts},
       {"15 */4 * * *", OneConc.Workers.LawPulse},
       {"20 9 * * 1", OneConc.Workers.WeeklyScout}
     ]}
  ]

config :phoenix, :json_library, Jason

config :logger, :default_formatter,
  format: "$time $metadata[$level] $message\n",
  metadata: [:request_id]

import_config "#{config_env()}.exs"
