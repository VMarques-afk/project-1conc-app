defmodule OneConc.Repo.Migrations.AddConfirmations do
  use Ecto.Migration

  def up do
    # Cada linha é um parecer do motor sobre uma versão exata de um conteúdo (o "carimbo").
    create table(:confirmations, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :kind, :text, null: false
      add :item_id, :uuid, null: false
      add :subject_id, :text, null: false
      add :engine, :text, null: false
      add :engine_version, :integer, null: false
      add :content_hash, :text, null: false
      add :released, :boolean, null: false
      add :checks, :map, null: false
      add :evidence, {:array, :map}, null: false, default: []
      add :chunk_ids, {:array, :uuid}, null: false, default: []
      add :errors, {:array, :map}, null: false, default: []
      add :source_model, :text
      timestamps(updated_at: false)
    end

    create index(:confirmations, [:kind, :item_id, :inserted_at])
    create index(:confirmations, [:subject_id])

    # Como o conteúdo era antes de cada correção.
    create table(:content_revisions, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :kind, :text, null: false
      add :item_id, :uuid, null: false
      add :reason, :text, null: false
      add :before, :map, null: false
      add :after, :map, null: false
      timestamps(updated_at: false)
    end

    create index(:content_revisions, [:kind, :item_id])

    execute("""
    create function public.keep_history() returns trigger language plpgsql as $$
    begin
      raise exception 'o histórico do motor não pode ser alterado nem apagado';
    end $$
    """)

    for table <- ~w(confirmations content_revisions) do
      execute("alter table public.#{table} enable row level security")
      execute("revoke all on public.#{table} from anon, authenticated")

      execute("""
      create trigger #{table}_keep_history before update or delete on public.#{table}
      for each row execute function public.keep_history()
      """)
    end
  end

  def down, do: raise(Ecto.MigrationError, "Migração sem volta: restaure um backup.")
end
