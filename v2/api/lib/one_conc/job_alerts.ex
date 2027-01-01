defmodule OneConc.JobAlerts do
  @moduledoc """
  Torna visível toda falha de tarefa em segundo plano: registra no log e, se
  `ALERT_WEBHOOK_URL` existir, envia um aviso (Slack, Discord ou similar).
  """
  require Logger

  def attach do
    :telemetry.attach("one-conc-job-alerts", [:oban, :job, :exception], &__MODULE__.handle/4, nil)
  end

  def handle(_event, _measurements, %{job: job} = meta, _config) do
    message =
      "Tarefa falhou: #{job.worker} (tentativa #{job.attempt}/#{job.max_attempts}): " <>
        inspect(meta[:reason], limit: 20, printable_limit: 500)

    Logger.error(message)

    # Só avisa fora do log quando as tentativas acabaram, para não gerar ruído.
    if job.attempt >= job.max_attempts, do: notify(message)
  end

  defp notify(message) do
    if url = Application.get_env(:one_conc, :alert_webhook_url) do
      Task.Supervisor.start_child(OneConc.TaskSupervisor, fn ->
        case Req.post(OneConc.HTTP.new(url: url, json: %{text: message, content: message})) do
          {:ok, %{status: status}} when status in 200..299 -> :ok
          other -> Logger.error("Aviso externo não foi entregue: #{inspect(other, limit: 5)}")
        end
      end)
    end
  end
end
