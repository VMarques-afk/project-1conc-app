defmodule OneConc.Workers.ManageAgents do
  @moduledoc "Rodada periódica do Gerente. Não usa IA."
  use Oban.Worker, queue: :maintenance, max_attempts: 1

  @impl true
  def perform(_job), do: OneConc.Agents.Manager.run()
end
