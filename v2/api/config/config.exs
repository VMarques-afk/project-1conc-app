import Config

config :one_conc,
  ecto_repos: [OneConc.Repo],
  # Limites diários por aluno (proteção de custo da IA).
  ai_daily_limits: %{tutor: 60, exam: 20, essay: 12, lesson: 8},
  # Desligado até ganhar um sistema próprio.
  tutor_enabled: false,
  # Pedidos por dia: `daily_requests` é a verba que o Gerente divide entre os agentes;
  # `background_requests` é o teto de tudo o que roda sem um aluno esperando.
  agents: %{daily_requests: 240, background_requests: 400},
  # Aulas adiantadas por dia e a cada rodada, para o aluno não esperar (cada uma usa 2 pedidos).
  lesson_stock: %{daily: 30, batch: 1},
  # Material que cada assunto dos planos de estudo precisa ter, além dos três níveis do capítulo.
  stock_goals: %{questions: 30, cards: 24},
  # Dólares por milhão de tokens, {entrada, saída}. Vazio no plano gratuito; com a chave paga,
  # `runtime.exs` preenche.
  ai_prices: %{},
  ai_models: ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
  # Chat precisa responder em poucos segundos, por isso começa pelo modelo mais rápido.
  ai_chat_models: ["gemini-3.5-flash-lite", "gemini-3.6-flash"],
  # No plano gratuito, os modelos "flash" têm 20 pedidos por dia; os "lite", bem mais.
  ai_question_models: ["gemini-3.5-flash-lite", "gemini-3.6-flash"],
  # A conferência começa por outro modelo, para não repetir o viés de quem elaborou.
  # Com raciocínio alto, os dois acertaram as 26 questões reais importadas (medido em 12/2026).
  ai_verifier_models: ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"],
  # Última leitura dos capítulos: os modelos mais fortes, nunca o que escreveu.
  ai_reviewer_models: ["gemini-3.6-flash", "gemini-3.8-flash"],
  # Questões por disciplina e formato, e lotes por dia (cada lote usa 2 pedidos e 1 vetor).
  question_stock: %{target: 20, daily_batches: 120},
  # Motor de confirmação: lotes de 5 questões por dia, com até 2 pedidos cada.
  confirmation: %{daily_batches: 100},
  # Vetores das leis: por rodada (a cada 10 minutos) e por dia.
  library_embeddings: %{batch: 40, daily: 800},
  # Espera, em ms, entre rodadas de um trabalho em segundo plano com a IA sobrecarregada.
  ai_overload_wait: 20_000,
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
  queues: [exams: 5, lessons: 2, content: 1, stock: 1, confirmation: 1, maintenance: 1],
  plugins: [
    {Oban.Plugins.Pruner, max_age: 60 * 60 * 24 * 14},
    {Oban.Plugins.Lifeline, rescue_after: :timer.minutes(15)},
    {Oban.Plugins.Cron,
     crontab: [
       {"* * * * *", OneConc.Workers.ExpireAttempts},
       {"*/10 * * * *", OneConc.Workers.ManageAgents},
       {"*/3 * * * *", OneConc.Workers.StockQuestions},
       {"2-59/5 * * * *", OneConc.Workers.StockLessons},
       {"1-59/4 * * * *", OneConc.Workers.StockCards},
       {"*/10 * * * *", OneConc.Workers.EmbedLibrary},
       {"6-59/10 * * * *", OneConc.Workers.ConfirmContent},
       {"40 7 * * *", OneConc.Workers.SyncLaws},
       {"15 */4 * * *", OneConc.Workers.LawPulse},
       {"35 */2 * * *", OneConc.Workers.FetchNews},
       {"20 9 * * 1", OneConc.Workers.WeeklyScout}
     ]}
  ]

config :phoenix, :json_library, Jason

config :logger, :default_formatter,
  format: "$time $metadata[$level] $message\n",
  metadata: [:request_id]

import_config "#{config_env()}.exs"
