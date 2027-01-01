defmodule OneConc.Exams.Attempt do
  @moduledoc "Uma prova feita por um aluno. O servidor é dono do estado, do prazo e da nota."
  use OneConc.Schema

  @open ~w(preparando pronta em_andamento)

  schema "exam_attempts" do
    field :user_id, :binary_id
    field :slot_id, :string
    field :title, :string
    field :kind, :string
    field :area, :string
    field :board, :string
    field :question_format, :string
    field :penalty_factor, :float
    field :duration_minutes, :integer
    field :question_count, :integer
    field :status, :string
    field :error_message, :string
    field :started_at, :utc_datetime_usec
    field :deadline_at, :utc_datetime_usec
    field :finished_at, :utc_datetime_usec
    field :correct_count, :integer
    field :wrong_count, :integer
    field :blank_count, :integer
    field :score_percent, :float
    field :elapsed_seconds, :integer
    field :penalty_points, :integer, default: 0
    has_many :answers, OneConc.Exams.Answer, preload_order: [asc: :position]
    timestamps()
  end

  def open_statuses, do: @open
end

defmodule OneConc.Exams.Answer do
  @moduledoc "Resposta de uma questão dentro de uma prova."
  use OneConc.Schema

  schema "exam_answers" do
    belongs_to :attempt, OneConc.Exams.Attempt
    belongs_to :question, OneConc.Exams.Question
    field :position, :integer
    field :selected_option, :string
    field :time_spent_ms, :integer, default: 0
    field :option_switches, :integer, default: 0
    field :is_correct, :boolean
    timestamps()
  end
end
