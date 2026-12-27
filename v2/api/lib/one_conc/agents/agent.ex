defmodule OneConc.Agents.Agent do
  @moduledoc "Agente exclusivo de um concurso e de sua banca."
  use OneConc.Schema

  schema "exam_agents" do
    field :contest_slug, :string
    field :name, :string
    field :organ, :string
    field :board, :string
    field :question_format, :string
    field :status, :string, default: "ativo"
    field :status_reason, :string
    field :paused_until, :utc_datetime_usec
    field :released_at, :utc_datetime_usec
    field :rules, :map
    field :rules_version, :integer, default: 1
    field :priority, :float, default: 1.0
    field :daily_requests, :integer, default: 0
    timestamps()
  end
end
