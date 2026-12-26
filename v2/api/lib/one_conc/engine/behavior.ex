defmodule OneConc.Engine.Behavior do
  @moduledoc """
  Diagnóstico de tempo e hesitação por resposta e memória (Ebbinghaus) por disciplina.
  Porta fiel de `src/engine/behavioralAndMemory.ts`.
  """
  import OneConc.Engine.Num

  @ms_per_day 86_400_000
  @recency_lambda 0.25
  @retention_threshold 0.75
  @initial_stability 2.5
  @min_stability 0.75
  @max_stability 90.0

  def expected_time_seconds(b, word_count) do
    base = 12 + 0.375 * max(12, word_count)
    fixed(base * (1 + 0.22 * clamp(b, -1.2, 2.0)), 2)
  end

  def diagnose(attempt, gamma \\ 1.0) do
    expected =
      fixed(
        expected_time_seconds(attempt.difficulty_b, attempt.word_count) * clamp(gamma, 0.5, 2.6),
        2
      )

    tau = fixed(max(0.5, attempt.time_spent_seconds) / expected, 3)
    switches = max(0, attempt.option_switches)
    eta = fixed(min(1, 0.35 * switches + 0.65 * max(0, tau - 1.3)), 3)
    {quadrant, summary} = quadrant(attempt.is_correct, tau, eta, switches)

    %{
      expected_time_seconds: expected,
      tau: tau,
      eta: eta,
      quadrant: quadrant,
      summary_pt_br: summary
    }
  end

  defp quadrant(nil, _tau, _eta, _switches),
    do:
      {"strategic_blank",
       "Omissão estratégica (em branco): evitou penalidade da banca, mas o tópico permanece sem confirmação de domínio."}

  defp quadrant(true, tau, eta, switches) when eta >= 0.6,
    do:
      {"fragile_guess_or_elimination",
       "Domínio Frágil: acertou, mas com alta hesitação (#{switches} troca(s), ritmo #{js_round(tau * 100)}% do esperado) — reforço de distratores recomendado."}

  defp quadrant(true, _tau, eta, _switches) when eta < 0.3,
    do:
      {"solid_mastery",
       "Domínio Sólido: acerto seguro e fluido, elevando a estabilidade da memória."}

  defp quadrant(true, _tau, _eta, _switches),
    do:
      {"consolidated_with_effort",
       "Acerto Consciente: resolução correta com esforço analítico moderado."}

  defp quadrant(false, tau, _eta, _switches) when tau < 0.4,
    do:
      {"rushed_attention_error",
       "Leitura Apressada: respondeu em apenas #{js_round(tau * 100)}% do tempo esperado — atenção a pegadinhas literais da banca."}

  defp quadrant(false, tau, _eta, _switches) when tau > 1.4,
    do:
      {"deep_conceptual_gap",
       "Lacuna Conceitual: erro após tempo elevado (#{js_round(tau * 100)}% do esperado) — reduzir dificuldade e revisar base."}

  defp quadrant(false, _tau, _eta, _switches),
    do:
      {"misconception_or_trap",
       "Queda em Pegadinha: tempo de leitura adequado, mas houve confusão conceitual induzida pela banca."}

  @doc "Consolida ritmo, hesitação, recorrência de erro e retenção estimada de uma disciplina."
  def evaluate_subject(attempts, now_ms, gamma_fun \\ fn _attempt -> 1.0 end)

  def evaluate_subject([], _now_ms, _gamma_fun) do
    %{
      mean_tau: 1.0,
      mean_eta: 0.0,
      error_recurrence_rho: 0.0,
      memory_stability_days: @initial_stability,
      days_since_last_study: nil,
      retention_r: 0.0,
      needs_spaced_review: false,
      hours_until_review_due: 0,
      dominant_quadrant: nil,
      latest_attempt_diagnosis: nil
    }
  end

  def evaluate_subject(attempts, now_ms, gamma_fun) do
    sorted = Enum.sort_by(attempts, & &1.timestamp)
    n = length(sorted)

    initial = %{
      weight: 0.0,
      error: 0.0,
      tau: 0.0,
      eta: 0.0,
      stability: @initial_stability,
      quadrants: [],
      latest: nil
    }

    acc =
      sorted
      |> Enum.with_index()
      |> Enum.reduce(initial, fn {attempt, index}, acc ->
        diagnosis = diagnose(attempt, gamma_fun.(attempt))
        weight = :math.exp(-@recency_lambda * (n - 1 - index))

        %{
          weight: acc.weight + weight,
          error: acc.error + severity(attempt.is_correct, diagnosis.quadrant) * weight,
          tau: acc.tau + diagnosis.tau * weight,
          eta: acc.eta + diagnosis.eta * weight,
          stability: evolve_stability(acc.stability, diagnosis.quadrant),
          quadrants: add_quadrant(acc.quadrants, diagnosis.quadrant, weight),
          latest: diagnosis
        }
      end)

    last_timestamp = List.last(sorted).timestamp
    days_since = max(0, (now_ms - last_timestamp) / @ms_per_day)
    retention = fixed(:math.exp(-days_since / acc.stability), 4)
    remaining_days = max(0, -acc.stability * :math.log(@retention_threshold) - days_since)

    # Empate mantém o primeiro quadrante observado, como no motor original.
    {dominant, _score} = Enum.max_by(acc.quadrants, &elem(&1, 1))

    %{
      mean_tau: fixed(acc.tau / acc.weight, 3),
      mean_eta: fixed(acc.eta / acc.weight, 3),
      error_recurrence_rho: fixed(clamp(acc.error / acc.weight, 0, 1), 4),
      memory_stability_days: fixed(acc.stability, 2),
      days_since_last_study: fixed(days_since, 3),
      retention_r: retention,
      needs_spaced_review: retention < @retention_threshold,
      hours_until_review_due: js_round(remaining_days * 24),
      dominant_quadrant: dominant,
      latest_attempt_diagnosis: acc.latest
    }
  end

  defp severity(false, _quadrant), do: 1.0
  defp severity(nil, _quadrant), do: 0.5
  defp severity(true, "fragile_guess_or_elimination"), do: 0.25
  defp severity(true, _quadrant), do: 0.0

  defp evolve_stability(days, quadrant) do
    next =
      case quadrant do
        "solid_mastery" -> days * 1.38 + 0.75
        "consolidated_with_effort" -> days * 1.18 + 0.35
        "fragile_guess_or_elimination" -> days * 1.03
        "strategic_blank" -> days * 0.82
        "rushed_attention_error" -> days * 0.62
        "misconception_or_trap" -> days * 0.62
        "deep_conceptual_gap" -> days * 0.48
      end

    clamp(next, @min_stability, @max_stability)
  end

  defp add_quadrant(quadrants, quadrant, weight) do
    if List.keymember?(quadrants, quadrant, 0) do
      Enum.map(quadrants, fn
        {^quadrant, score} -> {quadrant, score + weight}
        other -> other
      end)
    else
      quadrants ++ [{quadrant, weight}]
    end
  end
end
