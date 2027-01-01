defmodule OneConc.School.Progress do
  @moduledoc "Situação do aluno em cada nível de cada tópico da trilha."
  use Ecto.Schema

  @primary_key false
  schema "lesson_progress" do
    field :user_id, :binary_id, primary_key: true
    field :subject_id, :string, primary_key: true
    field :topic, :string, primary_key: true
    field :level, :integer, primary_key: true, default: 1
    field :lesson_id, :binary_id
    field :status, :string, default: "em_andamento"
    field :answers, :map, default: %{}
    field :best_score, :float
    field :tries, :integer, default: 0
    field :stage, :integer, default: 0
    field :review_at, :utc_datetime_usec
    field :completed_at, :utc_datetime_usec
    timestamps(type: :utc_datetime_usec)
  end
end
