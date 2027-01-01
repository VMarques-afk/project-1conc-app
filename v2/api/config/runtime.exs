import Config

if config_env() != :test do
  required = fn name ->
    case System.get_env(name) do
      value when value in [nil, ""] -> raise "Variável de ambiente obrigatória ausente: #{name}"
      value -> value
    end
  end

  optional = fn name ->
    case System.get_env(name) do
      "" -> nil
      value -> value
    end
  end

  # Conexão com o banco: TLS com verificação do certificado, salvo em desenvolvimento local.
  ssl =
    case {System.get_env("DATABASE_SSL", "verify"), optional.("DATABASE_CA_CERT")} do
      {"disable", _cert} ->
        false

      {"verify", nil} ->
        raise "Defina DATABASE_CA_CERT com o certificado (PEM) baixado do painel do Supabase, " <>
                "ou DATABASE_SSL=disable apenas para banco local."

      {"verify", pem} ->
        certs = for {:Certificate, der, _} <- :public_key.pem_decode(pem), do: der
        if certs == [], do: raise("DATABASE_CA_CERT não contém um certificado PEM válido.")
        host = URI.parse(required.("DATABASE_URL")).host

        [
          verify: :verify_peer,
          cacerts: certs,
          server_name_indication: String.to_charlist(host),
          customize_hostname_check: [
            match_fun: :public_key.pkix_verify_hostname_match_fun(:https)
          ]
        ]
    end

  # Entrar só com o e-mail deixa qualquer pessoa abrir a conta de outra: nunca fora do computador local.
  email_only_login = System.get_env("EMAIL_ONLY_LOGIN") == "true"

  if email_only_login and ssl != false,
    do: raise("EMAIL_ONLY_LOGIN só pode ser usado com banco local (DATABASE_SSL=disable).")

  config :one_conc, OneConc.Repo,
    url: required.("DATABASE_URL"),
    pool_size: String.to_integer(System.get_env("POOL_SIZE", "10")),
    ssl: ssl

  config :one_conc, OneConcWeb.Endpoint,
    url: [host: System.get_env("API_HOST", "localhost"), port: 443, scheme: "https"],
    secret_key_base: required.("SECRET_KEY_BASE")

  if config_env() == :prod do
    config :one_conc, OneConcWeb.Endpoint,
      http: [ip: {0, 0, 0, 0}, port: String.to_integer(System.get_env("PORT", "4000"))]
  end

  # Só com a chave paga do Gemini: limite de gasto por dia, em dólares. Ele troca os limites do plano
  # gratuito por outros maiores, e o trabalho automático para quando o valor acaba.
  if budget = optional.("AI_DAILY_BUDGET_USD") do
    budget =
      case Float.parse(budget) do
        {value, ""} when value > 0 -> value
        _invalid -> raise "AI_DAILY_BUDGET_USD deve ser um número maior que zero, como 5 ou 2.5."
      end

    config :one_conc,
      ai_daily_budget_usd: budget,
      # Preços de https://ai.google.dev/gemini-api/docs/pricing a partir de 01/01/2027.
      ai_prices: %{
        "gemini-3.6-flash" => {1.50, 7.50},
        "gemini-3.8-flash" => {1.50, 7.50},
        "gemini-3.5-flash-lite" => {0.30, 2.50},
        "gemini-3.1-flash-lite" => {0.25, 1.50},
        "gemini-embedding-001" => {0.15, 0.0}
      },
      agents: %{daily_requests: 3000, background_requests: 6000},
      lesson_stock: %{daily: 280, batch: 4},
      question_stock: %{target: 20, daily_batches: 1200}

    config :one_conc, Oban, queues: [lessons: 5, stock: 3]
  end

  config :one_conc,
    email_only_login: email_only_login,
    email_login_admin: email_only_login && optional.("LOCAL_ADMIN_EMAIL"),
    supabase_url: required.("SUPABASE_URL") |> String.trim_trailing("/"),
    # Só para projetos que ainda usam a chave JWT legada (HS256).
    supabase_jwt_secret: optional.("SUPABASE_JWT_SECRET"),
    gemini_api_key: optional.("GEMINI_API_KEY"),
    alert_webhook_url: optional.("ALERT_WEBHOOK_URL"),
    cors_origins:
      required.("CORS_ORIGINS") |> String.split(",", trim: true) |> Enum.map(&String.trim/1)
end
