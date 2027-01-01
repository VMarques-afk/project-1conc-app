defmodule OneConc.Release do
  @moduledoc "Comandos para rodar no servidor, onde o Mix não existe."
  @app :one_conc

  def migrate do
    Application.load(@app)
    Application.ensure_all_started(:ssl)

    {:ok, _, _} = Ecto.Migrator.with_repo(OneConc.Repo, &Ecto.Migrator.run(&1, :up, all: true))
    :ok
  end

  @doc "Traz o conteúdo público do projeto atual (somente leitura na origem)."
  def import_legacy do
    Application.load(@app)
    {:ok, _} = Application.ensure_all_started(:req)

    {:ok, summary, _} =
      Ecto.Migrator.with_repo(OneConc.Repo, fn _repo -> OneConc.LegacyImport.run() end)

    IO.inspect(summary, label: "Importação")
  end
end
