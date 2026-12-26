defmodule OneConc.Engine.Calibration do
  @moduledoc """
  Calibração coletiva (Bayes empírico) da dificuldade e do tempo por tópico.
  Porta fiel de `src/engine/collectiveCalibrator.ts`.
  """
  import OneConc.Engine.Num
  alias OneConc.Engine.Behavior

  @kappa 20

  def key(subject_id, topic), do: {String.trim(subject_id), String.trim(topic)}

  def build_map(stats), do: Map.new(stats, &{key(&1.subject_id, &1.topic), calibrate_topic(&1)})

  def calibrate_topic(raw) do
    n = max(0, js_round(raw.answered_attempts))
    alpha = fixed(n / (n + @kappa), 4)

    empirical_b =
      invert_3pl(raw.empirical_accuracy, raw.mean_guessing_c, raw.mean_discrimination_a)

    delta_b = fixed(clamp(alpha * (empirical_b - raw.mean_prior_b), -1.5, 1.5), 4)
    prior_time = Behavior.expected_time_seconds(raw.mean_prior_b, max(12, raw.mean_word_count))
    ratio = clamp(max(3, raw.median_time_seconds) / max(5, prior_time), 0.55, 2.45)

    %{
      sample_size_n: n,
      difficulty_shift_delta_b: delta_b,
      time_multiplier_gamma: fixed((1 - alpha) * 1.0 + alpha * ratio, 4)
    }
  end

  defp invert_3pl(accuracy, c, a) do
    c = clamp(c, 0, 0.55)
    a = max(0.4, a)
    star = clamp((accuracy - c) / (1 - c), 0.035, 1 - 0.035)
    fixed(clamp(-(1 / a) * :math.log(star / (1 - star)), -2.2, 2.2), 4)
  end

  @doc "Devolve a tentativa com a dificuldade ajustada e o multiplicador de tempo do tópico."
  def apply_to(attempt, calibration) do
    case Map.get(calibration, key(attempt.subject_id, attempt.topic)) do
      %{sample_size_n: n} = topic when n > 0 ->
        b = fixed(clamp(attempt.difficulty_b + topic.difficulty_shift_delta_b, -2.2, 2.2), 3)
        {%{attempt | difficulty_b: b}, topic.time_multiplier_gamma}

      _none ->
        {attempt, 1.0}
    end
  end

  def gamma(attempt, calibration), do: attempt |> apply_to(calibration) |> elem(1)
end
