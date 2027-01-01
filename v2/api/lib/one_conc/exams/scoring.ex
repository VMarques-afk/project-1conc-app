defmodule OneConc.Exams.Scoring do
  @moduledoc "Correção da prova conforme a regra da banca."

  @doc "Classifica a resposta: certa, errada ou em branco (`nil`)."
  def correct?(nil, _correct_ids), do: nil
  def correct?(selected, correct_ids), do: selected in correct_ids

  @doc "No Cebraspe, cada erro anula um acerto; a nota nunca fica abaixo de zero."
  def summarize(results, penalty_factor) do
    correct = Enum.count(results, &(&1 == true))
    wrong = Enum.count(results, &(&1 == false))
    total = length(results)
    net = max(0, correct - wrong * penalty_factor)

    %{
      correct_count: correct,
      wrong_count: wrong,
      blank_count: total - correct - wrong,
      score_percent: if(total == 0, do: 0.0, else: Float.round(net / total * 100, 1))
    }
  end
end
