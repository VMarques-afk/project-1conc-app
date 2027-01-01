defmodule OneConc.Engine.Decision do
  @moduledoc """
  Une TRI, comportamento e edital para calcular a prioridade Ω de cada disciplina
  e planejar o próximo lote. Porta fiel de `src/engine/decisionEngine.ts`.
  """
  import OneConc.Engine.Num
  alias OneConc.Engine.{Behavior, Calibration, Irt}

  def priority_weights(blueprint, answered_count) do
    exploring? = answered_count < 15

    {w1, w2, w3, w4, w5, reason} =
      if exploring?,
        do: {0.32, 0.16, 0.14, 0.10, 0.28, "Modo Sondagem Inicial (<15 itens)"},
        else: {0.22, 0.22, 0.28, 0.18, 0.10, "Modo Consolidação & Ataque a Lacunas"}

    {w3, w5, reason} =
      if blueprint.penalty_factor > 0 do
        {w3 + 0.06 * min(1.5, blueprint.penalty_factor), w5 + 0.03,
         reason <> " + Blindagem Anti-Penalidade (#{blueprint.board})"}
      else
        {w3, w5, reason}
      end

    sum = w1 + w2 + w3 + w4 + w5

    %{
      w1_syllabus: fixed(w1 / sum, 4),
      w2_proficiency_gap: fixed(w2 / sum, 4),
      w3_error_recurrence: fixed(w3 / sum, 4),
      w4_forgetting_curve: fixed(w4 / sum, 4),
      w5_epistemic_uncertainty: fixed(w5 / sum, 4),
      adaptation_profile: reason
    }
  end

  @doc "Avalia todas as disciplinas do edital e planeja `batch_size` questões."
  def evaluate(blueprint, all_attempts, batch_size, now_ms, calibration \\ %{}) do
    attempts = Enum.filter(all_attempts, &(&1.blueprint_id == blueprint.id))
    weights = priority_weights(blueprint, Enum.count(attempts, &(not is_nil(&1.is_correct))))
    by_subject = Enum.group_by(attempts, & &1.subject_id)

    states =
      blueprint.subjects
      |> Enum.map(
        &subject_state(&1, Map.get(by_subject, &1.id, []), weights, now_ms, calibration)
      )
      |> Enum.sort_by(& &1.priority_omega, :desc)

    %{
      blueprint_id: blueprint.id,
      evaluated_at: now_ms,
      weights_used: weights,
      subject_states: states,
      review_queue_subjects:
        Enum.filter(states, &(&1.needs_spaced_review or &1.error_recurrence_rho >= 0.45)),
      next_batch_plan: plan_batch(blueprint, states, by_subject, max(1, batch_size))
    }
  end

  defp subject_state(subject, raw_attempts, weights, now_ms, calibration) do
    attempts = Enum.map(raw_attempts, &(&1 |> Calibration.apply_to(calibration) |> elem(0)))
    irt = Irt.estimate(attempts)
    memory = Behavior.evaluate_subject(attempts, now_ms, &Calibration.gamma(&1, calibration))
    collective = collective_stats(subject, calibration)
    syllabus_weight = fixed(subject.weight_percent / 100, 4)
    uncertainty = fixed(clamp(irt.sigma / Irt.prior_sigma(), 0, 1), 4)
    {directive, target_b} = directive(attempts, irt, memory)

    omega =
      fixed(
        weights.w1_syllabus * syllabus_weight +
          weights.w2_proficiency_gap * (1 - irt.normalized_mastery) +
          weights.w3_error_recurrence * memory.error_recurrence_rho +
          weights.w4_forgetting_curve * (1 - memory.retention_r) +
          weights.w5_epistemic_uncertainty * uncertainty,
        4
      )

    %{
      subject_id: subject.id,
      subject_name: subject.name,
      syllabus_weight_p: syllabus_weight,
      theta: irt.theta,
      sigma: irt.sigma,
      normalized_mastery: irt.normalized_mastery,
      normalized_uncertainty: uncertainty,
      mean_tau: memory.mean_tau,
      mean_eta: memory.mean_eta,
      error_recurrence_rho: memory.error_recurrence_rho,
      retention_r: memory.retention_r,
      memory_stability_days: memory.memory_stability_days,
      needs_spaced_review: attempts != [] and memory.needs_spaced_review,
      hours_until_review_due: memory.hours_until_review_due,
      answered_count: irt.answered_count,
      blank_count: irt.blank_count,
      is_confident: irt.is_confident,
      dominant_quadrant: memory.dominant_quadrant,
      target_difficulty_b: target_b,
      recommended_level: Irt.level(target_b),
      pedagogical_directive: directive,
      priority_omega: omega,
      collective_sample_size: collective.n,
      mean_collective_delta_b: collective.delta_b,
      mean_collective_time_gamma: collective.gamma,
      explainable_diagnosis_pt_br: diagnosis_text(attempts, irt, memory, collective)
    }
  end

  defp collective_stats(subject, calibration) do
    topics =
      subject.syllabus_topics
      |> Enum.map(&Map.get(calibration, Calibration.key(subject.id, &1)))
      |> Enum.filter(&(&1 && &1.sample_size_n > 0))

    case length(topics) do
      0 ->
        %{n: 0, delta_b: 0.0, gamma: 1.0}

      count ->
        %{
          n: topics |> Enum.map(& &1.sample_size_n) |> Enum.sum(),
          delta_b:
            fixed((topics |> Enum.map(& &1.difficulty_shift_delta_b) |> Enum.sum()) / count, 3),
          gamma: fixed((topics |> Enum.map(& &1.time_multiplier_gamma) |> Enum.sum()) / count, 3)
        }
    end
  end

  defp directive([], irt, _memory), do: {"explore_initial_baseline", irt.target_difficulty_b}

  defp directive(_attempts, irt, memory) do
    base = irt.target_difficulty_b

    cond do
      memory.dominant_quadrant == "deep_conceptual_gap" ->
        {"rebuild_foundations", fixed(clamp(base - 0.40, -1.75, 1.85), 3)}

      memory.dominant_quadrant == "fragile_guess_or_elimination" ->
        {"reinforce_distractors", fixed(clamp(base - 0.15, -1.75, 1.85), 3)}

      memory.dominant_quadrant == "rushed_attention_error" ->
        {"train_literal_traps", base}

      memory.needs_spaced_review ->
        {"spaced_memory_refresh", base}

      not irt.is_confident or irt.answered_count < 3 ->
        {"explore_initial_baseline", base}

      true ->
        {"advance_complexity", base}
    end
  end

  defp diagnosis_text(attempts, irt, memory, collective) do
    header = "Proficiência θ=#{signed(irt.theta, 2)} (±#{format(irt.sigma, 2)})"

    body =
      cond do
        attempts == [] ->
          ["Assunto ainda não sondado — priorizado pelo peso do edital e incerteza máxima."]

        memory.needs_spaced_review ->
          [
            memory.latest_attempt_diagnosis.summary_pt_br,
            "Alerta Ebbinghaus: retenção caiu para #{js_round(memory.retention_r * 100)}% (<75%) — revisão imediata."
          ]

        true ->
          [
            memory.latest_attempt_diagnosis.summary_pt_br,
            "Retenção estimada: #{js_round(memory.retention_r * 100)}% (próxima revisão em ~#{memory.hours_until_review_due}h)."
          ]
      end

    crowd =
      if collective.n > 0,
        do: [
          "Multidão (n=#{collective.n}): Δb=#{signed(collective.delta_b, 2)}, ritmo #{format(collective.gamma, 2)}x."
        ],
        else: []

    Enum.join([header] ++ body ++ crowd, " | ")
  end

  defp plan_batch(_blueprint, [], _by_subject, _size), do: []

  defp plan_batch(blueprint, states, by_subject, size) do
    top = Enum.take(states, 3)
    powered = Enum.map(top, &:math.pow(max(0.01, &1.priority_omega), 1.8))
    total = Enum.sum(powered)
    counts = powered |> Enum.map(&max(1, js_round(&1 / total * size))) |> balance(size)

    for {state, count} <- Enum.zip(top, counts), count > 0 do
      subject = Enum.find(blueprint.subjects, &(&1.id == state.subject_id))
      {topic, keywords} = priority_topic(subject, Map.get(by_subject, subject.id, []))

      %{
        subject_id: state.subject_id,
        subject_name: state.subject_name,
        topic: topic,
        question_count: count,
        target_difficulty_b: state.target_difficulty_b,
        recommended_level: state.recommended_level,
        pedagogical_directive: state.pedagogical_directive,
        priority_omega: state.priority_omega,
        weak_keywords_to_target: keywords
      }
    end
  end

  # Corrige o resíduo de arredondamento para a soma fechar exatamente em `size`.
  defp balance(counts, size) do
    case Enum.sum(counts) do
      ^size ->
        counts

      total when total < size ->
        List.update_at(counts, 0, &(&1 + size - total))

      _total ->
        last_index = length(counts) - 1
        index = Enum.find(last_index..0//-1, &(Enum.at(counts, &1) > 1))

        if index do
          counts |> List.update_at(index, &(&1 - 1)) |> balance(size)
        else
          # Lote menor que o número de disciplinas: corta as menos prioritárias.
          counts |> Enum.with_index() |> Enum.map(fn {c, i} -> if i < size, do: c, else: 0 end)
        end
    end
  end

  defp priority_topic(%{syllabus_topics: []} = subject, _attempts), do: {subject.name, []}

  defp priority_topic(subject, attempts) do
    recent = Enum.sort_by(attempts, & &1.timestamp, :desc)
    by_topic = Enum.group_by(recent, & &1.topic)

    topic =
      Enum.max_by(subject.syllabus_topics, fn topic ->
        case Map.get(by_topic, topic, []) do
          [] -> 0.65
          list -> Enum.count(list, &(&1.is_correct != true)) / length(list)
        end
      end)

    keywords =
      recent
      |> Enum.reject(&(&1.is_correct == true))
      |> Enum.flat_map(& &1.keywords)
      |> Enum.uniq()
      |> Enum.take(6)

    {topic, keywords}
  end
end
