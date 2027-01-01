defmodule OneConc.Engine.Irt do
  @moduledoc """
  TRI de 3 parâmetros (3PL): probabilidade, informação de Fisher e estimativa
  MAP da proficiência. Porta fiel de `src/engine/irtEstimator.ts`; a paridade é
  conferida em `test/engine_golden_test.exs`.
  """
  import OneConc.Engine.Num

  @theta_min -3.0
  @theta_max 3.0
  @prior_sigma 1.5
  @confidence_threshold 0.65
  @anchor_intermediario -0.25

  def prior_sigma, do: @prior_sigma

  def guessing_c("multiple_choice_5"), do: 0.20
  def guessing_c("multiple_choice_4"), do: 0.25
  def guessing_c("true_false_penalty"), do: 0.50

  def probability(theta, b, a, c) do
    a = max(0.2, a)
    c = clamp(c, 0, 0.55)
    exponent = clamp(-a * (theta - b), -30, 30)
    c + (1 - c) / (1 + :math.exp(exponent))
  end

  def fisher_information(theta, b, a, c) do
    a_eff = max(0.2, a)
    c = clamp(c, 0, 0.55)
    p = theta |> probability(b, a, c) |> clamp(1.0e-6, 1 - 1.0e-6)
    star = (p - c) / (1 - c)
    a_eff * a_eff * star * star * ((1 - p) / p)
  end

  def normalize_theta(theta), do: 1 / (1 + :math.exp(-theta))

  def level(b) when b < -0.75, do: "iniciante"
  def level(b) when b < 0.30, do: "intermediario"
  def level(b) when b < 1.25, do: "avancado"
  def level(_b), do: "especialista"

  @doc "Estima theta e sigma. Itens em branco (`is_correct: nil`) não contam como erro."
  def estimate(attempts) do
    answered = Enum.reject(attempts, &is_nil(&1.is_correct))
    blank_count = length(attempts) - length(answered)

    if answered == [] do
      %{
        theta: 0.0,
        sigma: @prior_sigma,
        normalized_mastery: 0.5,
        answered_count: 0,
        blank_count: blank_count,
        is_confident: false,
        recommended_level: "intermediario",
        target_difficulty_b: @anchor_intermediario
      }
    else
      estimate_answered(answered, blank_count)
    end
  end

  defp estimate_answered(answered, blank_count) do
    prior_precision = 1 / (@prior_sigma * @prior_sigma)
    theta = newton(0.0, answered, prior_precision, 25)

    information =
      Enum.reduce(answered, prior_precision, fn item, acc ->
        acc +
          fisher_information(
            theta,
            clamp(item.difficulty_b, -2.5, 2.5),
            item.discrimination_a,
            item.guessing_c
          )
      end)

    sigma = fixed(1 / :math.sqrt(information), 4)
    theta = fixed(theta, 4)
    confident? = sigma <= @confidence_threshold

    # Enquanto a incerteza é alta, amortece promoções acima do nível intermediário.
    confidence_ratio =
      clamp((@prior_sigma - sigma) / (@prior_sigma - @confidence_threshold), 0.25, 1.0)

    raw_target = theta + 0.15

    guarded_target =
      if raw_target > 0 and not confident?, do: raw_target * confidence_ratio, else: raw_target

    target_b = guarded_target |> clamp(-1.75, 1.85) |> fixed(3)

    %{
      theta: theta,
      sigma: sigma,
      normalized_mastery: fixed(normalize_theta(theta), 4),
      answered_count: length(answered),
      blank_count: blank_count,
      is_confident: confident?,
      recommended_level: level(target_b),
      target_difficulty_b: target_b
    }
  end

  defp newton(theta, _items, _prior, 0), do: theta

  defp newton(theta, items, prior_precision, iterations_left) do
    {gradient, information} =
      Enum.reduce(items, {-theta * prior_precision, prior_precision}, fn item, {grad, info} ->
        u = if item.is_correct, do: 1, else: 0
        a = max(0.2, item.discrimination_a)
        b = clamp(item.difficulty_b, -2.5, 2.5)
        c = clamp(item.guessing_c, 0, 0.55)
        p = theta |> probability(b, a, c) |> clamp(1.0e-6, 1 - 1.0e-6)
        star = (p - c) / (1 - c)
        {grad + a * star * ((u - p) / p), info + a * a * star * star * ((1 - p) / p)}
      end)

    step = clamp(gradient / max(information, 1.0e-4), -0.75, 0.75)
    theta = clamp(theta + step, @theta_min, @theta_max)

    if abs(step) < 1.0e-4,
      do: theta,
      else: newton(theta, items, prior_precision, iterations_left - 1)
  end
end
