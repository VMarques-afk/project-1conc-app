defmodule OneConc.MixProject do
  use Mix.Project

  def project do
    [
      app: :one_conc,
      version: "2.0.0",
      elixir: "~> 1.18",
      elixirc_paths: elixirc_paths(Mix.env()),
      start_permanent: Mix.env() == :prod,
      aliases: aliases(),
      deps: deps(),
      releases: [one_conc: [include_executables_for: [:unix]]]
    ]
  end

  def application,
    do: [mod: {OneConc.Application, []}, extra_applications: [:logger, :runtime_tools, :xmerl]]

  def cli, do: [preferred_envs: [precommit: :test]]

  defp elixirc_paths(:test), do: ["lib", "test/support"]
  defp elixirc_paths(_env), do: ["lib"]

  defp deps do
    [
      {:phoenix, "~> 1.7"},
      {:phoenix_ecto, "~> 4.6"},
      {:ecto_sql, "~> 3.12"},
      {:postgrex, "~> 0.20"},
      {:oban, "~> 2.19"},
      {:bandit, "~> 1.6"},
      {:jason, "~> 1.4"},
      {:req, "~> 0.5"},
      # Certificados raiz: a imagem de produção não traz os do sistema.
      {:castore, "~> 1.0"},
      {:jose, "~> 1.11"},
      {:cors_plug, "~> 3.0"}
    ]
  end

  defp aliases do
    [
      "ecto.setup": ["ecto.create --quiet", "ecto.migrate"],
      test: ["ecto.create --quiet", "ecto.migrate --quiet", "test"],
      precommit: ["compile --warnings-as-errors", "format --check-formatted", "test"]
    ]
  end
end
