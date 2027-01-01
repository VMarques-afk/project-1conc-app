defmodule OneConc.Repo.Migrations.CreateStudy do
  use Ecto.Migration

  def up do
    alter table(:student_study_profiles) do
      add :target_contest, :text
      add :exam_date, :date
      add :daily_minutes, :integer, null: false, default: 60
    end

    create constraint(:student_study_profiles, :student_study_profiles_daily_minutes,
             check: "daily_minutes between 15 and 600"
           )

    create table(:study_time, primary_key: false) do
      add :user_id, auth_user(), primary_key: true
      add :day, :date, primary_key: true
      add :subject_id, :text, primary_key: true
      add :seconds, :integer, null: false
    end

    create table(:study_cards, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :subject_id, :text, null: false
      add :topic, :text, null: false
      add :kind, :text, null: false
      add :front, :text, null: false
      add :back, :text, null: false
      add :origin, :text, null: false
      add :source_references, {:array, :text}, null: false, default: []
      # Se um trecho usado deixar de valer, o card some junto.
      add :chunk_ids, {:array, :uuid}, null: false, default: []
      add :content_hash, :text, null: false
      timestamps(updated_at: false)
    end

    create unique_index(:study_cards, [:content_hash])
    create index(:study_cards, [:subject_id, :topic])

    create constraint(:study_cards, :study_cards_kind,
             check: "kind in ('conceito', 'regra', 'pegadinha', 'macete')"
           )

    create constraint(:study_cards, :study_cards_origin, check: "origin in ('acervo', 'ia')")

    create table(:study_card_reviews, primary_key: false) do
      add :user_id, auth_user(), primary_key: true

      add :card_id, references(:study_cards, type: :uuid, on_delete: :delete_all),
        primary_key: true

      add :box, :integer, null: false
      add :due_at, :utc_datetime_usec, null: false
      add :reviews, :integer, null: false, default: 1
      add :reviewed_at, :utc_datetime_usec, null: false
    end

    for table <- ~w(study_time study_cards study_card_reviews) do
      execute("alter table public.#{table} enable row level security")
      execute("revoke all on public.#{table} from anon, authenticated")
    end
  end

  def down, do: raise(Ecto.MigrationError, "Migração sem volta: restaure um backup.")

  defp auth_user, do: references(:users, prefix: "auth", type: :uuid, on_delete: :delete_all)
end
