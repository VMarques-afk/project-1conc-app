defmodule OneConc.Workers.ConfirmContent do
  @moduledoc """
  Aciona o motor de confirmação: na hora, para o que vai sair em uma prova (`ids`), e aos poucos,
  para o resto do banco, dentro da verba.
  """
  use Oban.Worker, queue: :confirmation, max_attempts: 1
  import Ecto.Query
  require Logger
  alias OneConc.{AI, Confirmation, Repo}

  @batch 5
  @pause_seconds 5
  # É a atividade que mais gasta: sem isto, sobraria pouco para criar conteúdo.
  @budget_share 0.25

  @impl true
  def timeout(_job), do: :timer.minutes(12)

  @impl true
  def perform(%{args: args}) do
    %{daily_batches: limit} = Application.fetch_env!(:one_conc, :confirmation)
    ids = args["ids"] || []

    with true <- AI.configured?() and batches_today() < limit,
         true <- AI.Spend.within_budget?("confirmacao", @budget_share),
         [_ | _] = batch <- Confirmation.next_batch(@batch, ids) do
      case Confirmation.confirm(batch) do
        {:ok, count} ->
          Logger.info("Motor conferiu #{count} questões de #{subject(batch)}")
          # Um pedido de prova segue até o fim; o resto espera o próximo horário.
          if ids != [] and count > 0,
            do: args |> new(schedule_in: @pause_seconds) |> Oban.insert!()

          :ok

        {:error, reason} ->
          Logger.warning("Motor não conferiu (#{subject(batch)}): #{inspect(reason)}")
          {:cancel, "lote não conferido"}
      end
    else
      _nothing_to_do -> {:cancel, "nada a conferir agora"}
    end
  end

  defp subject([{question, _hash} | _]), do: question.subject_tag

  defp batches_today do
    midnight = DateTime.new!(Date.utc_today(), ~T[00:00:00.000000])
    worker = inspect(__MODULE__)

    Repo.aggregate(
      from(j in Oban.Job,
        where: j.worker == ^worker and j.state == "completed" and j.completed_at >= ^midnight
      ),
      :count
    )
  end
end
