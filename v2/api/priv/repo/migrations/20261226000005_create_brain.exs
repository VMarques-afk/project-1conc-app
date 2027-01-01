defmodule OneConc.Repo.Migrations.CreateBrain do
  use Ecto.Migration

  def up do
    # Trechos copiados de uma lei oficial; nos demais, fica vazio.
    alter table(:knowledge_chunks) do
      add :law_id, :text
      add :embedded_at, :utc_datetime_usec
    end

    create index(:knowledge_chunks, [:law_id])

    create table(:tutor_messages, primary_key: false) do
      add :id, :bigserial, primary_key: true

      add :user_id,
          references(:users, prefix: "auth", type: :uuid, on_delete: :delete_all),
          null: false

      add :sender, :text, null: false
      add :text, :text, null: false
      add :sources, {:array, :text}, null: false, default: []
      timestamps(updated_at: false)
    end

    create index(:tutor_messages, [:user_id, :id])

    create constraint(:tutor_messages, :tutor_messages_sender,
             check: "sender in ('student', 'tutor')"
           )

    execute("alter table public.tutor_messages enable row level security")
    execute("revoke all on public.tutor_messages from anon, authenticated")
  end

  def down, do: raise(Ecto.MigrationError, "Migração sem volta: restaure um backup.")
end
