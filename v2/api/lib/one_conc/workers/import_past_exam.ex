defmodule OneConc.Workers.ImportPastExam do
  @moduledoc "Lê uma prova antiga em etapas: primeiro o gabarito, depois as questões em lotes."
  use Oban.Worker,
    queue: :content,
    max_attempts: 5,
    unique: [period: :infinity, states: [:available, :scheduled], keys: [:past_exam_id]]

  require Logger
  alias OneConc.Exams.PastExams
  alias OneConc.Repo

  @impl true
  def timeout(_job), do: :timer.minutes(8)

  # A cota da IA pode demorar a voltar: 5, 10, 15 e 20 minutos.
  @impl true
  def backoff(%{attempt: attempt}), do: attempt * 300

  @impl true
  def perform(%{args: %{"past_exam_id" => id}} = job) do
    case Repo.get(PastExams.PastExam, id) do
      %{status: "lendo"} = exam -> run(exam, job)
      _done_or_deleted -> :ok
    end
  end

  defp run(exam, job) do
    case PastExams.step(exam) do
      :continue ->
        %{past_exam_id: exam.id} |> new(schedule_in: 3) |> Oban.insert!()
        :ok

      :done ->
        :ok

      {:error, reason} ->
        Logger.warning("Prova antiga não lida: #{inspect(reason)}")

        if job.attempt >= job.max_attempts do
          PastExams.fail(exam, "A IA não conseguiu ler o arquivo. Tente continuar mais tarde.")
          {:cancel, "leitura não concluída"}
        else
          {:error, reason}
        end
    end
  end
end
