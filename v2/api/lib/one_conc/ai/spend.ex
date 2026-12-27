defmodule OneConc.AI.Spend do
  @moduledoc """
  Livro de gastos da IA: cada pedido vira uma linha, com quem pediu, para quê e quantos tokens.
  O custo em dólar só aparece para modelos com preço em `:ai_prices`; no plano gratuito, o que
  se esgota é a quantidade de pedidos.
  """
  import Ecto.Query
  alias OneConc.{Repo, Students}

  def record(model, meta, usage, ok?) do
    Repo.insert_all("ai_usage_events", [
      %{
        agent_id: meta[:agent_id] && Ecto.UUID.dump!(meta[:agent_id]),
        purpose: to_string(meta[:purpose] || "outros"),
        model: model,
        input_tokens: count(usage["promptTokenCount"]),
        output_tokens: count(usage["candidatesTokenCount"]) + count(usage["thoughtsTokenCount"]),
        ok: ok?,
        inserted_at: DateTime.utc_now()
      }
    ])

    :ok
  end

  defp count(value) when is_integer(value) and value > 0, do: value
  defp count(_missing), do: 0

  @doc "Ainda cabe trabalho em segundo plano hoje? Os alunos têm limites próprios (`AI.Quota`)."
  def background_room? do
    limit = Application.fetch_env!(:one_conc, :agents).background_requests

    used =
      Repo.aggregate(
        from(e in since(midnight()), where: e.purpose in ~w(questoes cards aulas_estoque)),
        :count
      )

    used < limit
  end

  @doc "Pedidos feitos hoje por agente."
  def requests_today do
    from(e in since(midnight()),
      where: not is_nil(e.agent_id),
      group_by: e.agent_id,
      select: {type(e.agent_id, :binary_id), count()}
    )
    |> Repo.all()
    |> Map.new()
  end

  @doc "Gasto agrupado por `:purpose`, `:model` ou `:agent_id` nos últimos dias (1 = hoje)."
  def summary(field, days) do
    from(e in since(DateTime.add(midnight(), 1 - days, :day)),
      group_by: [field(e, ^field), e.model],
      select: %{
        key: field(e, ^field),
        model: e.model,
        requests: count(),
        failures: filter(count(), not e.ok),
        input_tokens: sum(e.input_tokens),
        output_tokens: sum(e.output_tokens)
      }
    )
    |> Repo.all()
    |> Enum.group_by(& &1.key)
    |> Enum.map(fn {key, rows} ->
      total = fn field -> rows |> Enum.map(&Map.fetch!(&1, field)) |> Enum.sum() end

      %{
        key: key(field, key),
        requests: total.(:requests),
        failures: total.(:failures),
        input_tokens: total.(:input_tokens),
        output_tokens: total.(:output_tokens),
        cost_usd: cost(rows)
      }
    end)
    |> Enum.sort_by(& &1.requests, :desc)
  end

  defp key(:agent_id, id) when is_binary(id), do: Ecto.UUID.cast!(id)
  defp key(_field, value), do: value

  # Sem o preço de algum modelo usado, o total seria enganoso: melhor não mostrar.
  defp cost(rows) do
    prices = Application.get_env(:one_conc, :ai_prices, %{})

    if Enum.all?(rows, &Map.has_key?(prices, &1.model)) do
      rows
      |> Enum.map(fn row ->
        {input, output} = prices[row.model]
        (row.input_tokens * input + row.output_tokens * output) / 1_000_000
      end)
      |> Enum.sum()
    end
  end

  defp since(moment), do: from(e in "ai_usage_events", where: e.inserted_at >= ^moment)

  # O dia do gasto é o de Brasília, como no resto do sistema.
  defp midnight, do: Students.today() |> DateTime.new!(~T[03:00:00.000000])
end
