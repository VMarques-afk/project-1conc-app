defmodule OneConc.EngineGoldenTest do
  @moduledoc """
  Compara o motor em Elixir com as saídas do motor TypeScript original.
  Para regenerar os casos: `node v2/api/test/golden/generate.ts`.
  """
  use ExUnit.Case, async: true
  alias OneConc.Engine.{Calibration, Decision, ReviewCards}

  @cases __DIR__ |> Path.join("golden/engine_cases.json") |> File.read!() |> JSON.decode!()

  for {golden, index} <- Enum.with_index(@cases) do
    @golden golden
    test "caso #{index}: mesma decisão e mesmos cards do motor original" do
      input = atomize(Map.take(@golden, ~w(blueprint attempts stats batchSize now)))
      calibration = Calibration.build_map(input.stats)

      report =
        Decision.evaluate(
          input.blueprint,
          input.attempts,
          input.batch_size,
          input.now,
          calibration
        )

      assert_same(@golden["report"]["subjectStates"], report.subject_states, "estado")
      assert_same(@golden["report"]["nextBatchPlan"], report.next_batch_plan, "plano")

      cards = ReviewCards.build(input.blueprint, input.attempts, 12, input.now, calibration)
      assert_same(@golden["cards"], cards, "card")
    end
  end

  test "o plano nunca passa do tamanho do lote, mesmo com menos vagas que disciplinas" do
    input = @cases |> hd() |> Map.take(~w(blueprint attempts now)) |> atomize()

    for size <- 1..8 do
      plan = Decision.evaluate(input.blueprint, input.attempts, size, input.now).next_batch_plan
      assert plan |> Enum.map(& &1.question_count) |> Enum.sum() == size
    end
  end

  defp assert_same(expected, actual, path) when is_list(expected) do
    assert length(expected) == length(actual), "#{path}: tamanhos diferentes"

    expected
    |> Enum.zip(actual)
    |> Enum.with_index()
    |> Enum.each(fn {{e, a}, i} -> assert_same(e, a, "#{path}[#{i}]") end)
  end

  defp assert_same(expected, actual, path) when is_map(expected) do
    Enum.each(expected, fn {key, value} ->
      assert_same(value, Map.fetch!(actual, to_key(key)), "#{path}.#{key}")
    end)
  end

  defp assert_same(expected, actual, path) when is_number(expected),
    do: assert_in_delta(expected, actual, 1.0e-9, path)

  defp assert_same(expected, actual, path),
    do: assert(expected == actual, "#{path}: #{inspect(expected)} != #{inspect(actual)}")

  defp atomize(map) when is_map(map), do: Map.new(map, fn {k, v} -> {to_key(k), atomize(v)} end)
  defp atomize(list) when is_list(list), do: Enum.map(list, &atomize/1)
  defp atomize(value), do: value

  defp to_key(key), do: key |> Macro.underscore() |> String.to_atom()
end
