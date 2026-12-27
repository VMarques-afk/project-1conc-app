defmodule OneConc.School.Pace do
  @moduledoc """
  Escolhe a profundidade das aulas pelo tempo real do aluno: dias até a prova × minutos por
  dia × parte do plano reservada à teoria. Pouco tempo pede aulas curtas e só o essencial;
  muito tempo permite aulas detalhadas do edital inteiro.
  """

  @minutes %{"rapida" => 10, "completa" => 25, "detalhada" => 40}
  # Folga para revisar e refazer aulas.
  @usable 0.8

  def depths, do: ~w(rapida completa detalhada)
  def minutes(depth), do: Map.fetch!(@minutes, depth)

  @doc "`fits` é quantos tópicos cabem até a prova (todos, se não há data marcada)."
  def choose(nil, _daily_minutes, _phase, topics), do: result("completa", topics, topics)

  def choose(days_left, daily_minutes, phase, topics) do
    available = max(1, days_left) * daily_minutes * phase.mix.theory / 100 * @usable

    depth =
      if phase.id == "reta_final",
        do: "rapida",
        else: Enum.find(~w(detalhada completa), "rapida", &(@minutes[&1] * topics <= available))

    result(depth, max(1, min(topics, floor(available / @minutes[depth]))), topics)
  end

  defp result(depth, fits, topics),
    do: %{depth: depth, lesson_minutes: @minutes[depth], fits: fits, topics: topics}
end
