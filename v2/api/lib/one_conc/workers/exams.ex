defmodule OneConc.Workers.ExpireAttempts do
  @moduledoc "Entrega, a cada minuto, as provas cujo tempo acabou com o navegador fechado."
  use Oban.Worker, queue: :maintenance, max_attempts: 1

  @impl true
  def perform(_job) do
    OneConc.Exams.expire_overdue()
    :ok
  end
end

defmodule OneConc.Workers.PrepareExam do
  @moduledoc "Gera as questões que faltam para uma prova e a libera para o aluno."
  use Oban.Worker, queue: :exams, max_attempts: 2, unique: [period: 300, keys: [:attempt_id]]
  require Logger
  alias OneConc.AI.{QuestionGenerator, Quota}
  alias OneConc.{Exams, Repo, Students}

  @max_rounds 2

  @impl true
  def timeout(_job), do: :timer.minutes(8)

  @impl true
  def perform(%{args: %{"attempt_id" => id}}) do
    case Repo.get(Exams.Attempt, id) do
      %{status: "preparando"} = attempt ->
        profile = Repo.get!(Students.Profile, attempt.user_id)
        generate_missing(attempt, profile, @max_rounds)
        {questions, _still_missing} = Exams.missing_targets(attempt, profile)
        {:ok, _attempt} = Exams.finish_preparation(attempt, questions)
        :ok

      _done_or_deleted ->
        :ok
    end
  end

  defp generate_missing(_attempt, _profile, 0), do: :ok

  defp generate_missing(attempt, profile, rounds) do
    case Exams.missing_targets(attempt, profile) do
      {_questions, []} ->
        :ok

      {_questions, missing} ->
        results =
          missing
          |> Task.async_stream(&generate(&1, attempt),
            max_concurrency: 3,
            timeout: :timer.minutes(3),
            on_timeout: :kill_task
          )
          |> Enum.map(fn
            {:ok, result} -> result
            {:exit, reason} -> {:error, reason}
          end)

        for {:error, reason} <- results,
            do: Logger.warning("Questões não geradas: #{inspect(reason)}")

        # Insistir só vale a pena se alguma geração funcionou.
        if Enum.any?(results, &match?({:ok, [_ | _]}, &1)),
          do: generate_missing(attempt, profile, rounds - 1)
    end
  end

  defp generate(target, attempt) do
    with :ok <- Quota.consume(attempt.user_id, :exam),
         do: QuestionGenerator.generate(target, attempt)
  end
end
