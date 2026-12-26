defmodule OneConc.Engine.ReviewCards do
  @moduledoc """
  Cards de revisão espaçada a partir das respostas do aluno.
  Porta de `src/engine/spacedReviewCards.ts`.
  """
  import OneConc.Engine.Num
  alias OneConc.Engine.{Behavior, Calibration}

  def build(blueprint, all_attempts, max_cards, now_ms, calibration \\ %{}) do
    attempts = Enum.filter(all_attempts, &(&1.blueprint_id == blueprint.id))
    by_subject = Enum.group_by(attempts, & &1.subject_id)

    memory =
      Map.new(blueprint.subjects, fn subject ->
        calibrated =
          by_subject
          |> Map.get(subject.id, [])
          |> Enum.map(&(&1 |> Calibration.apply_to(calibration) |> elem(0)))

        {subject.id,
         Behavior.evaluate_subject(calibrated, now_ms, &Calibration.gamma(&1, calibration))}
      end)

    names = Map.new(blueprint.subjects, &{&1.id, &1.name})

    attempts
    |> Enum.sort_by(& &1.timestamp, :desc)
    |> Enum.uniq_by(& &1.question_id)
    |> Enum.flat_map(fn raw ->
      {attempt, gamma} = Calibration.apply_to(raw, calibration)
      diagnosis = Behavior.diagnose(attempt, gamma)
      subject_memory = Map.get(memory, attempt.subject_id)

      case classify(attempt, diagnosis, subject_memory) do
        nil -> []
        card -> [Map.merge(card, common(attempt, diagnosis, subject_memory, names))]
      end
    end)
    |> Enum.sort_by(& &1.urgency_score, :desc)
    |> Enum.take(max_cards)
  end

  defp common(attempt, diagnosis, memory, names) do
    %{
      id: "srs-#{attempt.question_id}-#{attempt.timestamp}",
      question_id: attempt.question_id,
      subject_id: attempt.subject_id,
      subject_name: Map.get(names, attempt.subject_id, attempt.subject_id),
      topic: attempt.topic,
      quadrant: diagnosis.quadrant,
      retention_percent: if(memory, do: js_round(memory.retention_r * 100), else: 100),
      hours_until_review_due: if(memory, do: memory.hours_until_review_due, else: 24)
    }
  end

  defp classify(%{is_correct: false} = attempt, diagnosis, _memory) do
    seconds = seconds(attempt)

    case diagnosis.quadrant do
      "deep_conceptual_gap" ->
        card(
          "error_recovery",
          "Lacuna Conceitual",
          0.95,
          "Lacuna Conceitual: erro após #{seconds}s (#{pace(diagnosis.tau)}) — revisão imediata de base agendada."
        )

      "rushed_attention_error" ->
        card(
          "error_recovery",
          "Erro por Pressa",
          0.88,
          "Leitura Apressada: marcou em apenas #{seconds}s (#{js_round(diagnosis.tau * 100)}% do tempo ideal) — atenção à literalidade da banca."
        )

      _trap ->
        card(
          "error_recovery",
          "Queda em Pegadinha",
          0.85,
          "Armadilha da Banca: ritmo normal (#{seconds}s), mas houve inversão conceitual (#{attempt.option_switches} troca(s))."
        )
    end
  end

  defp classify(%{is_correct: nil} = attempt, _diagnosis, _memory) do
    card(
      "strategic_blank",
      "Omissão Estratégica (Branco)",
      0.78,
      "Deixada em Branco após #{seconds(attempt)}s: protegeu sua nota líquida, mas precisamos converter este tópico em ponto ganho."
    )
  end

  defp classify(attempt, %{quadrant: "fragile_guess_or_elimination"} = diagnosis, memory) do
    hours = if memory, do: memory.hours_until_review_due, else: 24

    card(
      "fragile_hit",
      "Domínio Frágil (Hesitação)",
      0.82,
      "Domínio Frágil: você acertou, mas hesitou (#{attempt.option_switches} troca(s), #{pace(diagnosis.tau)}) — revisão agendada para ~#{max(6, hours)}h."
    )
  end

  defp classify(_attempt, _diagnosis, %{needs_spaced_review: true} = memory) do
    card(
      "ebbinghaus_decay",
      "Revisão Ebbinghaus (<75%)",
      0.75 + (0.75 - memory.retention_r),
      "Curva de Esquecimento: retenção estimada caiu para #{js_round(memory.retention_r * 100)}% — hora de reativar a memória de longo prazo."
    )
  end

  defp classify(_attempt, _diagnosis, _memory), do: nil

  defp card(category, label, urgency, headline),
    do: %{category: category, badge_label: label, urgency_score: urgency, headline: headline}

  defp seconds(attempt), do: js_round(attempt.time_spent_seconds)

  defp pace(tau) do
    case js_round((tau - 1) * 100) do
      pct when pct > 0 -> "#{pct}% acima do tempo esperado"
      pct -> "#{abs(pct)}% abaixo do tempo esperado"
    end
  end
end
