defmodule OneConc.Repo.Migrations.CreateAgentsAndSchool do
  use Ecto.Migration

  def up do
    # --- Agentes: um por concurso e banca ---------------------------------------------------
    create table(:exam_agents, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :contest_slug, :text, null: false
      add :name, :text, null: false
      add :organ, :text, null: false
      add :board, :text, null: false
      add :question_format, :text, null: false
      add :status, :text, null: false, default: "ativo"
      add :status_reason, :text
      # Pausa com data termina sozinha; sem data, só um administrador reativa.
      add :paused_until, :utc_datetime_usec
      # A qualidade é avaliada a partir da última liberação.
      add :released_at, :utc_datetime_usec, null: false
      add :rules, :map, null: false
      add :rules_version, :integer, null: false, default: 1
      add :priority, :float, null: false, default: 1.0
      add :daily_requests, :integer, null: false, default: 0
      timestamps()
    end

    create unique_index(:exam_agents, [:contest_slug])

    create constraint(:exam_agents, :exam_agents_status,
             check: "status in ('ativo', 'pausado', 'aposentado')"
           )

    create table(:exam_agent_runs, primary_key: false) do
      add :id, :bigserial, primary_key: true

      add :agent_id, references(:exam_agents, type: :uuid, on_delete: :delete_all), null: false

      add :subject_id, :text, null: false
      add :drafted, :integer, null: false
      add :approved, :integer, null: false
      timestamps(updated_at: false)
    end

    create index(:exam_agent_runs, [:agent_id, :inserted_at])

    # --- Gasto: uma linha por pedido à IA ---------------------------------------------------
    create table(:ai_usage_events, primary_key: false) do
      add :id, :bigserial, primary_key: true
      add :agent_id, references(:exam_agents, type: :uuid, on_delete: :nilify_all)
      add :purpose, :text, null: false
      add :model, :text, null: false
      add :input_tokens, :integer, null: false, default: 0
      add :output_tokens, :integer, null: false, default: 0
      add :ok, :boolean, null: false
      timestamps(updated_at: false)
    end

    create index(:ai_usage_events, [:inserted_at])
    create index(:ai_usage_events, [:agent_id, :inserted_at])

    # --- Provas antigas ---------------------------------------------------------------------
    create table(:past_exams, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :board, :text, null: false
      add :organ, :text, null: false
      add :role, :text, null: false
      add :exam_year, :integer, null: false
      add :booklet, :text
      add :source_url, :text
      add :question_format, :text
      add :file_hash, :text, null: false
      # Os PDFs são apagados assim que a leitura termina.
      add :exam_pdf, :binary
      add :key_pdf, :binary
      add :answer_key, :map, null: false, default: %{}
      add :total_questions, :integer
      add :status, :text, null: false, default: "lendo"
      add :error_message, :text
      add :report, :map, null: false, default: %{}
      add :created_by, :uuid
      timestamps()
    end

    create unique_index(:past_exams, [:file_hash])

    create constraint(:past_exams, :past_exams_status,
             check: "status in ('lendo', 'revisao', 'publicada', 'falhou')"
           )

    alter table(:exam_questions) do
      add :agent_id, references(:exam_agents, type: :uuid, on_delete: :nilify_all)
      add :past_exam_id, references(:past_exams, type: :uuid, on_delete: :nilify_all)
    end

    create index(:exam_questions, [:agent_id, :subject_id])
    create index(:exam_questions, [:past_exam_id])

    # --- Escola -----------------------------------------------------------------------------
    create table(:lessons, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :subject_id, :text, null: false
      add :topic, :text, null: false
      add :depth, :text, null: false
      add :title, :text, null: false
      add :content, :map, null: false
      add :source_references, {:array, :text}, null: false, default: []
      # Se um trecho usado deixar de valer, a aula some e outra é criada.
      add :chunk_ids, {:array, :uuid}, null: false, default: []
      add :source_model, :text
      add :is_active, :boolean, null: false, default: true
      timestamps(updated_at: false)
    end

    create unique_index(:lessons, [:subject_id, :topic, :depth],
             where: "is_active",
             name: :lessons_one_active
           )

    create constraint(:lessons, :lessons_depth,
             check: "depth in ('rapida', 'completa', 'detalhada')"
           )

    create table(:lesson_progress, primary_key: false) do
      add :user_id,
          references(:users, prefix: "auth", type: :uuid, on_delete: :delete_all),
          primary_key: true

      # O domínio é do tópico: trocar a versão da aula não apaga o que o aluno já aprendeu.
      add :subject_id, :text, primary_key: true
      add :topic, :text, primary_key: true
      add :lesson_id, references(:lessons, type: :uuid, on_delete: :nilify_all)
      add :status, :text, null: false, default: "em_andamento"
      add :answers, :map, null: false, default: %{}
      add :best_score, :float
      add :tries, :integer, null: false, default: 0
      add :stage, :integer, null: false, default: 0
      add :review_at, :utc_datetime_usec
      add :completed_at, :utc_datetime_usec
      timestamps()
    end

    create constraint(:lesson_progress, :lesson_progress_status,
             check: "status in ('em_andamento', 'concluida', 'dispensada')"
           )

    for table <-
          ~w(exam_agents exam_agent_runs ai_usage_events past_exams lessons lesson_progress) do
      execute("alter table public.#{table} enable row level security")
      execute("revoke all on public.#{table} from anon, authenticated")
    end
  end

  def down, do: raise(Ecto.MigrationError, "Migração sem volta: restaure um backup.")
end
