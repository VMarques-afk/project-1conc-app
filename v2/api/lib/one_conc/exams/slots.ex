defmodule OneConc.Exams.Slots do
  @moduledoc "Provas disponíveis para cada aluno, conforme área e banca."
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.Contests

  @labels %{
    "direito" => "Direito & Tribunais",
    "policial" => "Carreiras Policiais",
    "ti" => "TI & Dados"
  }

  @abandon_penalty 15
  @completion_bonus 3

  def abandon_penalty("avaliativa_real"), do: @abandon_penalty
  def abandon_penalty(_kind), do: 0
  def completion_bonus, do: @completion_bonus

  def list(area, board) do
    label = Map.fetch!(@labels, area)

    [
      slot("diagnostico-#{area}", "diagnostico", 10, 25, "Teste Diagnóstico — #{label}"),
      slot("orientativa-#{area}", "orientativa", 15, 30, "Prova Orientativa — #{label}"),
      slot("nao-oficial-rapida-#{area}", "nao_oficial", 15, 30, "Treino Livre — #{label}"),
      slot("nao-oficial-mista-#{area}", "nao_oficial", 20, 45, "Bateria Mista — #{board}"),
      slot("oficial-#{area}", "avaliativa_real", 30, 60, "Prova Oficial — #{board}")
    ]
    |> Enum.map(fn slot ->
      # A penalidade da banca vale só na prova oficial; os treinos não descontam pontos.
      penalty =
        if slot.kind == "avaliativa_real",
          do: Blueprints.for_area(area, board).penalty_factor,
          else: 0.0

      Map.merge(slot, %{
        area: area,
        board: board,
        question_format: Blueprints.question_format(board),
        penalty_factor: penalty
      })
    end)
  end

  def fetch("concurso-" <> _slug = slot_id, _area, _board), do: Contests.fetch(slot_id)

  def fetch(slot_id, area, board) do
    case Enum.find(list(area, board), &(&1.id == slot_id)) do
      nil -> {:error, :not_found}
      slot -> {:ok, slot}
    end
  end

  defp slot(id, kind, count, minutes, title),
    do: %{id: id, kind: kind, question_count: count, duration_minutes: minutes, title: title}
end
