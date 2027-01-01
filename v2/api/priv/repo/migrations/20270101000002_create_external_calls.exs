defmodule OneConc.Repo.Migrations.CreateExternalCalls do
  use Ecto.Migration

  def change do
    # O que o sistema buscou fora do banco. A IA tem registro próprio em `ai_usage_events`.
    create table(:external_calls) do
      add :host, :text, null: false
      add :ok, :boolean, null: false
      add :bytes, :integer, null: false, default: 0
      add :inserted_at, :naive_datetime_usec, null: false
    end

    create index(:external_calls, [:inserted_at])

    execute("alter table public.external_calls enable row level security", "")
    execute("revoke all on public.external_calls from anon, authenticated", "")
  end
end
