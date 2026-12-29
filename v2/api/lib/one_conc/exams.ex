defmodule OneConc.Exams do
  @moduledoc """
  Ciclo de vida das provas: preparar, iniciar, responder, entregar, abandonar e expirar.

  O navegador nunca recebe o gabarito antes da entrega, e nota, prazo e penalidades são
  sempre calculados aqui.
  """
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Confirmation
  alias OneConc.Engine.{Behavior, Irt}
  alias OneConc.Exams.{Answer, Assembly, Attempt, Question, Scoring, Slots}
  alias OneConc.{Progress, Repo, Students}
  alias OneConc.Workers.PrepareExam

  # Tolerância para a última resposta que estava em trânsito quando o tempo acabou.
  @grace_seconds 15
  @minimum_questions 5
  # Parte da prova que pode mudar de disciplina para abrir na hora.
  @max_swapped 0.3
  @max_time_per_question_ms 60 * 60 * 1000

  # --- Preparação -------------------------------------------------------------------------

  @doc "Abre a prova do aluno ou devolve a que já está em aberto (permite retomar)."
  def open(profile, slot_id) do
    with {:ok, slot} <- Slots.fetch(slot_id, profile.area, profile.board) do
      case current(profile.user_id, slot_id) do
        nil -> create(profile, slot)
        attempt -> {:ok, attempt}
      end
    end
  end

  defp current(user_id, slot_id) do
    from(a in Attempt,
      where:
        a.user_id == ^user_id and a.slot_id == ^slot_id and a.status in ^Attempt.open_statuses()
    )
    |> Repo.one()
    |> close_if_expired()
  end

  defp create(profile, slot) do
    attempt =
      struct!(
        Attempt,
        slot
        |> Map.drop([:id, :subjects, :organ, :role])
        |> Map.merge(%{user_id: profile.user_id, slot_id: slot.id, status: "preparando"})
      )

    result =
      Repo.transaction(fn ->
        # Dois cliques simultâneos não criam duas provas.
        case Repo.insert(attempt,
               on_conflict: :nothing,
               conflict_target:
                 {:unsafe_fragment,
                  "(user_id, slot_id) where status in ('preparando', 'pronta', 'em_andamento')"},
               returning: true
             ) do
          {:ok, %{inserted_at: _} = inserted} ->
            if Repo.get(Attempt, inserted.id), do: prepare(inserted, profile, slot), else: :exists
        end
      end)

    case result do
      {:ok, :exists} -> {:ok, current(profile.user_id, slot.id)}
      {:ok, attempt} -> {:ok, attempt}
    end
  end

  defp prepare(attempt, profile, slot) do
    targets = Assembly.targets(profile, slot)

    case Assembly.pick(targets, attempt) do
      {questions, []} ->
        attach(attempt, questions)

      {questions, missing} ->
        # Se falta pouco, completa com outras disciplinas da prova em vez de fazer o aluno esperar.
        gap = missing |> Enum.map(& &1.count) |> Enum.sum()
        completed = Assembly.fill(questions, attempt, Assembly.scope(slot), repeat: false)

        if gap <= attempt.question_count * @max_swapped and
             length(completed) == attempt.question_count do
          attach(attempt, completed)
        else
          %{attempt_id: attempt.id} |> PrepareExam.new() |> Oban.insert!()
          attempt
        end
    end
  end

  @doc "Chamado pela tarefa em segundo plano depois de gerar o que faltava."
  def missing_targets(attempt, profile) do
    {:ok, slot} = Slots.fetch(attempt.slot_id, attempt.area, attempt.board)

    profile
    |> Map.merge(%{area: attempt.area, board: attempt.board})
    |> Assembly.targets(slot)
    |> Assembly.pick(attempt)
  end

  @doc "Fecha a preparação com o melhor conjunto disponível, ou marca a falha para o aluno."
  def finish_preparation(attempt, questions) do
    {:ok, slot} = Slots.fetch(attempt.slot_id, attempt.area, attempt.board)

    Repo.transaction(fn ->
      attempt = lock(attempt.id)
      questions = Assembly.fill(questions, attempt, Assembly.scope(slot), repeat: true)

      cond do
        attempt.status != "preparando" ->
          attempt

        length(questions) < @minimum_questions ->
          update!(attempt,
            status: "falhou",
            error_message:
              "Não foi possível montar esta prova agora. Tente novamente em alguns minutos."
          )

        true ->
          attach(attempt, questions)
      end
    end)
  end

  defp attach(attempt, questions) do
    now = DateTime.utc_now()

    rows =
      questions
      |> Enum.shuffle()
      |> Enum.with_index(1)
      |> Enum.map(fn {question, position} ->
        %{
          id: Ecto.UUID.generate(),
          attempt_id: attempt.id,
          question_id: question.id,
          position: position,
          inserted_at: now,
          updated_at: now
        }
      end)

    Repo.insert_all(Answer, rows)
    Confirmation.request(questions)
    update!(attempt, status: "pronta", question_count: length(rows))
  end

  # --- Realização -------------------------------------------------------------------------

  def fetch(user_id, attempt_id) do
    with {:ok, id} <- Ecto.UUID.cast(attempt_id),
         %Attempt{} = attempt <- Repo.get_by(Attempt, id: id, user_id: user_id) do
      {:ok, close_if_expired(attempt) || Repo.get!(Attempt, id)}
    else
      _none -> {:error, :not_found}
    end
  end

  def with_questions(attempt), do: Repo.preload(attempt, [answers: :question], force: true)

  @doc "Dispara o cronômetro. Chamar de novo não reinicia o prazo."
  def start(user_id, attempt_id) do
    transition(user_id, attempt_id, fn
      %{status: "pronta"} = attempt ->
        now = DateTime.utc_now()

        {:ok,
         update!(attempt,
           status: "em_andamento",
           started_at: now,
           deadline_at: DateTime.add(now, attempt.duration_minutes, :minute)
         )}

      %{status: "em_andamento"} = attempt ->
        {:ok, attempt}

      _other ->
        {:error, :invalid_state}
    end)
  end

  def answer(user_id, attempt_id, question_id, params) do
    transition(user_id, attempt_id, fn attempt ->
      with :ok <- accepting_answers(attempt),
           {:ok, _answer} <- save_answer(attempt, question_id, params),
           do: {:ok, attempt}
    end)
  end

  @doc "Entrega a prova. Respostas enviadas junto valem apenas se ainda houver prazo."
  def submit(user_id, attempt_id, final_answers \\ []) do
    transition(user_id, attempt_id, fn
      %{status: "concluida"} = attempt ->
        {:ok, attempt}

      %{status: "em_andamento"} = attempt ->
        with :ok <- save_final_answers(attempt, final_answers), do: {:ok, grade(attempt)}

      _other ->
        {:error, :invalid_state}
    end)
  end

  defp save_final_answers(attempt, answers) do
    if accepting_answers(attempt) == :ok do
      Enum.reduce_while(answers, :ok, fn params, :ok ->
        case save_answer(attempt, params["questionId"], params) do
          {:ok, _answer} -> {:cont, :ok}
          error -> {:halt, error}
        end
      end)
    else
      :ok
    end
  end

  def abandon(user_id, attempt_id) do
    transition(user_id, attempt_id, fn
      # Desistir antes de o cronômetro começar não gera penalidade.
      %{status: status} = attempt when status in ["preparando", "pronta"] ->
        {:ok, update!(attempt, status: "abandonada", finished_at: DateTime.utc_now())}

      %{status: "em_andamento"} = attempt ->
        penalty = Slots.abandon_penalty(attempt.kind)
        Students.adjust_integrity(user_id, -penalty)

        {:ok,
         update!(attempt,
           status: "abandonada",
           finished_at: DateTime.utc_now(),
           elapsed_seconds: elapsed(attempt),
           penalty_points: penalty
         )}

      _other ->
        {:error, :invalid_state}
    end)
  end

  @doc "Entrega automaticamente as provas cujo prazo acabou, com o que foi salvo."
  def expire_overdue do
    ids =
      Repo.all(
        from a in Attempt,
          where: a.status == "em_andamento" and a.deadline_at < ^expiry_cutoff(),
          select: a.id
      )

    Enum.each(ids, &expire/1)
    length(ids)
  end

  # --- Resultados -------------------------------------------------------------------------

  def answer_text(question) do
    question.options
    |> Enum.filter(&(&1["id"] in question.correct_option_ids))
    |> Enum.map_join(" | ", &"#{&1["id"]}: #{&1["text"]}")
  end

  @doc "Último resultado de cada prova concluída, com o diagnóstico dos erros."
  def latest_results(user_id) do
    from(a in Attempt,
      where: a.user_id == ^user_id and a.status == "concluida",
      distinct: a.slot_id,
      order_by: [a.slot_id, desc: a.finished_at]
    )
    |> Repo.all()
    |> Enum.sort_by(& &1.finished_at, DateTime)
    |> Repo.preload(answers: :question)
  end

  def penalties(user_id) do
    from(a in Attempt,
      where: a.user_id == ^user_id and a.status == "abandonada" and a.penalty_points > 0,
      order_by: [desc: a.finished_at],
      preload: :answers
    )
    |> Repo.all()
  end

  @doc "Diagnóstico de uma resposta errada ou em branco, a partir do tempo e da hesitação."
  def diagnosis(answer, attempt), do: answer |> telemetry_row(attempt) |> Behavior.diagnose()

  # --- Internos ---------------------------------------------------------------------------

  defp transition(user_id, attempt_id, fun) do
    with {:ok, id} <- Ecto.UUID.cast(attempt_id) do
      Repo.transaction(fn ->
        with %Attempt{user_id: ^user_id} = attempt <- lock(id),
             {:ok, result} <- fun.(attempt) do
          result
        else
          {:error, reason} -> Repo.rollback(reason)
          _not_owner -> Repo.rollback(:not_found)
        end
      end)
    else
      :error -> {:error, :not_found}
    end
  end

  defp lock(id), do: Repo.one(from a in Attempt, where: a.id == ^id, lock: "for update")

  defp accepting_answers(%{status: "em_andamento", deadline_at: deadline}) do
    if DateTime.compare(deadline, expiry_cutoff()) == :gt, do: :ok, else: {:error, :time_is_up}
  end

  defp accepting_answers(_attempt), do: {:error, :invalid_state}

  defp expiry_cutoff, do: DateTime.add(DateTime.utc_now(), -@grace_seconds, :second)

  defp save_answer(attempt, question_id, params) do
    with {:ok, id} <- Ecto.UUID.cast(question_id),
         %Answer{} = answer <-
           Repo.get_by(Answer, attempt_id: attempt.id, question_id: id) |> Repo.preload(:question),
         {:ok, option} <- valid_option(params["selectedOption"], answer.question) do
      answer
      |> Ecto.Changeset.change(
        selected_option: option,
        time_spent_ms:
          bounded(params["timeSpentMs"], answer.time_spent_ms, @max_time_per_question_ms),
        option_switches: bounded(params["optionSwitches"], answer.option_switches, 50)
      )
      |> Repo.update()
    else
      _invalid -> {:error, :invalid_answer}
    end
  end

  defp valid_option(nil, _question), do: {:ok, nil}

  defp valid_option(option, question) do
    if Enum.any?(question.options, &(&1["id"] == option)), do: {:ok, option}, else: :error
  end

  # Os contadores só crescem: uma requisição atrasada não apaga uma mais nova.
  defp bounded(value, current, max) when is_integer(value) and value > current,
    do: min(value, max)

  defp bounded(_value, current, _max), do: current

  defp close_if_expired(%Attempt{status: "em_andamento"} = attempt) do
    if accepting_answers(attempt) == :ok do
      attempt
    else
      expire(attempt.id)
      nil
    end
  end

  defp close_if_expired(attempt), do: attempt

  defp expire(id) do
    Repo.transaction(fn ->
      attempt = lock(id)

      if attempt.status == "em_andamento" and accepting_answers(attempt) != :ok,
        do: grade(attempt)
    end)
  end

  defp grade(attempt) do
    answers = with_questions(attempt).answers

    graded =
      Enum.map(answers, fn answer ->
        correct? = Scoring.correct?(answer.selected_option, answer.question.correct_option_ids)

        %{
          (answer
           |> Ecto.Changeset.change(is_correct: correct?)
           |> Repo.update!())
          | question: answer.question
        }
      end)

    summary = graded |> Enum.map(& &1.is_correct) |> Scoring.summarize(attempt.penalty_factor)
    finished_at = Enum.min([DateTime.utc_now(), attempt.deadline_at], DateTime)

    Progress.record(attempt.user_id, Enum.map(graded, &persisted_row(&1, attempt, finished_at)))
    Students.after_completion(attempt.user_id, attempt.kind)

    update!(
      attempt,
      summary
      |> Map.merge(%{
        status: "concluida",
        finished_at: finished_at,
        elapsed_seconds: DateTime.diff(finished_at, attempt.started_at)
      })
      |> Map.to_list()
    )
  end

  defp telemetry_row(answer, attempt) do
    question = answer.question

    %{
      question_id: question.id,
      # Em prova de concurso, cada questão conta para a área a que pertence.
      blueprint_id: "area-#{question.area || attempt.area}",
      subject_id: question.subject_id,
      topic: question.topic_tag,
      keywords: [question.topic_tag],
      difficulty_b: question.difficulty_b,
      discrimination_a: question.discrimination_a,
      guessing_c: Irt.guessing_c(question.question_format),
      word_count: question.word_count,
      time_spent_seconds: answer.time_spent_ms / 1000,
      option_switches: answer.option_switches,
      is_correct: answer.is_correct
    }
  end

  defp persisted_row(answer, attempt, finished_at) do
    answer
    |> telemetry_row(attempt)
    |> Map.merge(%{
      attempt_uid: Ecto.UUID.generate(),
      client_sync_key: "#{attempt.id}:#{answer.question_id}",
      selected_option_ids: List.wrap(answer.selected_option),
      attempted_at_ms: DateTime.to_unix(finished_at, :millisecond)
    })
  end

  defp elapsed(attempt), do: DateTime.diff(DateTime.utc_now(), attempt.started_at)

  defp update!(attempt, changes), do: attempt |> Ecto.Changeset.change(changes) |> Repo.update!()

  # --- Revisão administrativa -------------------------------------------------------------

  def list_questions(status, limit \\ 50) do
    Repo.all(
      from q in Question,
        where: q.review_status == ^status,
        order_by: [desc: q.created_at],
        limit: ^limit
    )
  end

  def reject_question(admin_id, question_id),
    do: review_question(question_id, &decide(&1, admin_id, "rejeitada"))

  @doc """
  Aprova a questão. Sem área e disciplina ela nunca entraria em uma prova, então o revisor
  precisa informar `subject_id` quando a importação não conseguiu classificá-la.
  """
  def approve_question(admin_id, question_id, subject_id \\ nil) do
    review_question(question_id, fn question ->
      wanted = subject_id || question.subject_id

      case Enum.find(Blueprints.all_subjects(), &(&1.id == wanted)) do
        nil ->
          {:error, :subject_required}

        subject ->
          question
          |> Ecto.Changeset.change(area: subject.area, subject_id: subject.id)
          |> decide(admin_id, "aprovada")
      end
    end)
  end

  defp decide(question, admin_id, status) do
    question
    |> Ecto.Changeset.change(
      review_status: status,
      reviewed_by: admin_id,
      reviewed_at: DateTime.utc_now()
    )
    |> Repo.update()
  end

  defp review_question(question_id, fun) do
    with {:ok, id} <- Ecto.UUID.cast(question_id),
         %Question{} = question <- Repo.get(Question, id) do
      fun.(question)
    else
      _none -> {:error, :not_found}
    end
  end
end
