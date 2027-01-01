defmodule OneConc.Application do
  @moduledoc false
  use Application

  @impl true
  def start(_type, _args) do
    OneConc.JobAlerts.attach()

    children = [
      OneConc.Repo,
      OneConc.Auth.Jwks,
      {Task.Supervisor, name: OneConc.TaskSupervisor},
      OneConc.Agents.Classroom,
      {Oban, Application.fetch_env!(:one_conc, Oban)},
      OneConcWeb.Endpoint
    ]

    Supervisor.start_link(children, strategy: :one_for_one, name: OneConc.Supervisor)
  end
end
