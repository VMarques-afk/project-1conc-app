defmodule OneConc.Repo.Migrations.CreateV2Domain do
  use Ecto.Migration

  def up do
    # --- Banco de questões: separa prova real de questão gerada por IA ------------------
    execute("drop function if exists public.fetch_real_exam_few_shot(text, text, text, int)")
    execute("alter table public.past_real_exam_items rename to exam_questions")

    alter table(:exam_questions) do
      add :origin, :text, null: false, default: "prova_real"
      add :review_status, :text, null: false, default: "pendente"
      add :area, :text
      add :subject_id, :text
      add :difficulty_b, :float, null: false, default: 0.3
      add :discrimination_a, :float, null: false, default: 1.2
      add :source_references, {:array, :text}, null: false, default: []
      add :source_model, :text
      add :reviewed_by, :uuid
      add :reviewed_at, :utc_datetime_usec
    end

    create constraint(:exam_questions, :exam_questions_origin,
             check: "origin in ('prova_real', 'ia')"
           )

    create constraint(:exam_questions, :exam_questions_review_status,
             check: "review_status in ('pendente', 'verificada_auto', 'aprovada', 'rejeitada')"
           )

    create index(:exam_questions, [:area, :subject_id, :question_format, :review_status])

    # --- Provas: o servidor é dono do cronômetro, das respostas e da nota ---------------
    drop table(:student_exam_sessions)

    create table(:exam_attempts, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :user_id, auth_user(), null: false
      add :slot_id, :text, null: false
      add :title, :text, null: false
      add :kind, :text, null: false
      add :area, :text, null: false
      add :board, :text, null: false
      add :question_format, :text, null: false
      add :penalty_factor, :float, null: false, default: 0.0
      add :duration_minutes, :integer, null: false
      add :question_count, :integer, null: false
      add :status, :text, null: false
      add :error_message, :text
      add :started_at, :utc_datetime_usec
      add :deadline_at, :utc_datetime_usec
      add :finished_at, :utc_datetime_usec
      add :correct_count, :integer
      add :wrong_count, :integer
      add :blank_count, :integer
      add :score_percent, :float
      add :elapsed_seconds, :integer
      add :penalty_points, :integer, null: false, default: 0
      timestamps()
    end

    create constraint(:exam_attempts, :exam_attempts_status,
             check:
               "status in ('preparando', 'pronta', 'em_andamento', 'concluida', 'abandonada', 'falhou')"
           )

    create index(:exam_attempts, [:user_id, :finished_at])
    create index(:exam_attempts, [:deadline_at], where: "status = 'em_andamento'")

    create unique_index(:exam_attempts, [:user_id, :slot_id],
             where: "status in ('preparando', 'pronta', 'em_andamento')",
             name: :exam_attempts_one_open_per_slot
           )

    create table(:exam_answers, primary_key: false) do
      add :id, :uuid, primary_key: true

      add :attempt_id, references(:exam_attempts, type: :uuid, on_delete: :delete_all),
        null: false

      add :question_id, references(:exam_questions, type: :uuid), null: false
      add :position, :integer, null: false
      add :selected_option, :text
      add :time_spent_ms, :integer, null: false, default: 0
      add :option_switches, :integer, null: false, default: 0
      add :is_correct, :boolean
      timestamps()
    end

    create unique_index(:exam_answers, [:attempt_id, :question_id])
    create index(:exam_answers, [:question_id])

    # O motor trabalha com ponto flutuante; numeric exigiria conversão a cada leitura.
    for column <- ~w(difficulty_b discrimination_a guessing_c time_spent_seconds) do
      execute(
        "alter table public.user_attempt_telemetry alter column #{column} type double precision"
      )
    end

    # --- Redação ------------------------------------------------------------------------
    create table(:essays, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :user_id, auth_user(), null: false
      add :area, :text, null: false
      add :board, :text, null: false
      add :subject_id, :text, null: false
      add :topic, :text, null: false
      add :proposal, :map, null: false
      add :submitted_text, :text
      add :modality, :text
      add :ocr_sigma, :float, null: false, default: 0.0
      add :evaluation, :map
      add :evaluated_at, :utc_datetime_usec
      timestamps()
    end

    create index(:essays, [:user_id, :inserted_at])

    # --- Conteúdo coletado pela IA só é publicado depois de revisão humana --------------
    create table(:content_reviews, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :kind, :text, null: false
      add :external_id, :text, null: false
      add :title, :text, null: false
      add :source_url, :text
      add :payload, :map, null: false, default: %{}
      add :status, :text, null: false, default: "pendente"
      add :reviewed_by, :uuid
      add :reviewed_at, :utc_datetime_usec
      timestamps()
    end

    create constraint(:content_reviews, :content_reviews_kind,
             check: "kind in ('lei', 'edital', 'material')"
           )

    create constraint(:content_reviews, :content_reviews_status,
             check: "status in ('pendente', 'aprovada', 'rejeitada', 'irrelevante')"
           )

    create unique_index(:content_reviews, [:kind, :external_id])
    create index(:content_reviews, [:status, :inserted_at])

    # --- Consumo diário de IA por aluno -------------------------------------------------
    create table(:ai_usage, primary_key: false) do
      add :user_id, auth_user(), primary_key: true
      add :day, :date, primary_key: true
      add :kind, :text, primary_key: true
      add :used, :integer, null: false, default: 0
    end

    # Excluir a conta precisa apagar também o histórico de respostas.
    for table <- ~w(user_attempt_telemetry user_blueprints) do
      execute(
        "alter table public.#{table} add foreign key (user_id) references auth.users(id) on delete cascade"
      )
    end

    # --- Marcações do aluno (antes ficavam só no navegador e sumiam ao trocar de aparelho)
    create table(:study_marks, primary_key: false) do
      add :user_id, auth_user(), primary_key: true
      add :kind, :text, primary_key: true
      add :item_id, :text, primary_key: true
      add :marked_at, :utc_datetime_usec, null: false, default: fragment("now()")
    end

    create constraint(:study_marks, :study_marks_kind, check: "kind in ('material', 'erro')")

    for table <- ~w(exam_attempts exam_answers essays content_reviews ai_usage study_marks) do
      execute("alter table public.#{table} enable row level security")
    end

    Oban.Migration.up()
    execute("alter table public.oban_jobs enable row level security")
    execute("alter table public.oban_peers enable row level security")
  end

  def down, do: raise(Ecto.MigrationError, "Migração sem volta: restaure um backup.")

  defp auth_user, do: references(:users, prefix: "auth", type: :uuid, on_delete: :delete_all)
end
