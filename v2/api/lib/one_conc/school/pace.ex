defmodule OneConc.School.Pace do
  @moduledoc """
  Escolhe a profundidade das aulas pelo tempo real do aluno: dias até a prova × minutos por
  dia × parte do plano reservada à teoria. Pouco tempo pede aulas curtas e só o essencial;
  muito tempo permite estudar os três níveis de cada tópico do edital.
  """

  @minutes %{"rapida" => 10, "completa" => 25, "detalhada" => 40}
  # Do mais robusto ao mais enxuto: profundidade e quantos níveis de cada tópico.
  @plans [{"detalhada", 3}, {"completa", 3}, {"completa", 1}]
  # Folga para revisar e refazer aulas.
  @usable 0.8

  def depths, do: ~w(rapida completa detalhada)
  def minutes(depth), do: Map.fetch!(@minutes, depth)

  @doc "`fits` é quantos tópicos cabem até a prova (todos, se não há data marcada)."
  def choose(nil, _daily_minutes, _phase, topics), do: result({"completa", 3}, topics, topics)

  def choose(days_left, daily_minutes, phase, topics) do
    available = max(1, days_left) * daily_minutes * phase.mix.theory / 100 * @usable

    plan =
      if phase.id == "reta_final",
        do: {"rapida", 1},
        else: Enum.find(@plans, {"rapida", 1}, &(cost(&1) * topics <= available))

    result(plan, max(1, min(topics, floor(available / cost(plan)))), topics)
  end

  defp cost({depth, levels}), do: @minutes[depth] * levels

  defp result({depth, levels}, fits, topics),
    do: %{
      depth: depth,
      levels: levels,
      lesson_minutes: @minutes[depth],
      fits: fits,
      topics: topics
    }
end
