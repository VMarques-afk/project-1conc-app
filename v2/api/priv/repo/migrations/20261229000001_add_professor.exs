defmodule OneConc.Repo.Migrations.AddProfessor do
  use Ecto.Migration

  def up do
    # Cada tópico passa a ter três níveis: 1 fundamentos, 2 aprofundamento, 3 nível de prova.
    alter table(:lessons), do: add(:level, :integer, null: false, default: 1)
    alter table(:lesson_progress), do: add(:level, :integer, null: false, default: 1)

    drop index(:lessons, [:subject_id, :topic, :depth], name: :lessons_one_active)

    create unique_index(:lessons, [:subject_id, :topic, :depth, :level],
             where: "is_active",
             name: :lessons_one_active
           )

    create constraint(:lessons, :lessons_level, check: "level between 1 and 3")
    create constraint(:lesson_progress, :lesson_progress_level, check: "level between 1 and 3")

    execute("alter table lesson_progress drop constraint lesson_progress_pkey")
    execute("alter table lesson_progress add primary key (user_id, subject_id, topic, level)")

    # O plano de ensino de um tópico, escrito uma vez e usado pelos três níveis.
    create table(:course_plans, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :subject_id, :text, null: false
      add :topic, :text, null: false
      add :levels, :map, null: false
      add :source_model, :text
      timestamps(updated_at: false)
    end

    create unique_index(:course_plans, [:subject_id, :topic])

    create table(:placements, primary_key: false) do
      add :id, :uuid, primary_key: true

      add :user_id, references(:users, prefix: "auth", type: :uuid, on_delete: :delete_all),
        null: false

      add :subject_id, :text, null: false
      add :question_ids, {:array, :uuid}, null: false, default: []
      add :answers, {:array, :map}, null: false, default: []
      add :asked_at, :utc_datetime_usec, null: false
      add :level, :integer
      add :finished_at, :utc_datetime_usec
      timestamps()
    end

    create unique_index(:placements, [:user_id, :subject_id],
             where: "finished_at is null",
             name: :placements_one_open
           )

    create constraint(:placements, :placements_level, check: "level between 1 and 3")

    for table <- ~w(course_plans placements) do
      execute("alter table public.#{table} enable row level security")
      execute("revoke all on public.#{table} from anon, authenticated")
    end
  end

  def down, do: raise(Ecto.MigrationError, "Migração sem volta: restaure um backup.")
end
