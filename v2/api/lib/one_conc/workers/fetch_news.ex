defmodule OneConc.Workers.FetchNews do
  @moduledoc "Traz para o jornal as notícias novas das agências públicas."
  use Oban.Worker, queue: :content, max_attempts: 2, unique: [period: 600]
  require Logger
  alias OneConc.News

  @impl true
  def timeout(_job), do: :timer.minutes(10)

  @impl true
  def perform(_job) do
    results = Enum.map(News.sources(), &News.collect/1)
    errors = Enum.flat_map(results, fn {_saved, errors} -> errors end)
    feeds = News.sources() |> Enum.map(&length(&1.feeds)) |> Enum.sum()

    News.prune()
    Logger.info("Jornal: #{results |> Enum.map(&elem(&1, 0)) |> Enum.sum()} notícias novas")
    if errors != [], do: Logger.warning("Jornal, fontes com falha: #{inspect(errors)}")

    # A próxima rodada tenta de novo; só é falha quando nada respondeu.
    if length(errors) == feeds, do: {:error, "Nenhuma agência respondeu"}, else: :ok
  end
end
