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
  alias OneConc.{Agents, Exams, Repo, Students}

  @max_rounds 2
  # O aluno está esperando: melhor completar com o banco do que insistir por minutos.
  @round_timeout :timer.seconds(80)
  @retry_window_ms 40_000
  # Um pedido custa o mesmo com uma ou cinco questões, e as que sobram ficam no banco.
  @min_batch 5

  @impl true
  def timeout(_job), do: :timer.minutes(4)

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
        started = System.monotonic_time(:millisecond)
        agent = Agents.for_slot(attempt.slot_id)

        results =
          missing
          |> Task.async_stream(&generate(&1, attempt, agent),
            max_concurrency: 8,
            timeout: @round_timeout,
            on_timeout: :kill_task
          )
          |> Enum.map(fn
            {:ok, result} -> result
            {:exit, reason} -> {:error, reason}
          end)

        for {:error, reason} <- results,
            do: Logger.warning("Questões não geradas: #{inspect(reason)}")

        quick? = System.monotonic_time(:millisecond) - started < @retry_window_ms

        # Insistir só vale a pena se foi rápido e alguma geração funcionou.
        if quick? and Enum.any?(results, &match?({:ok, [_ | _]}, &1)),
          do: generate_missing(attempt, profile, rounds - 1)
    end
  end

  # Agente pausado não trabalha: a prova é completada com o banco geral.
  defp generate(_target, _attempt, %{status: "pausado"}), do: {:error, :agent_paused}

  defp generate(target, attempt, agent) do
    with :ok <- Quota.consume(attempt.user_id, :exam) do
      QuestionGenerator.generate(%{target | count: max(target.count, @min_batch)}, %{
        board: attempt.board,
        question_format: attempt.question_format,
        agent: agent,
        purpose: "provas"
      })
    end
  end
end
