defmodule OneConc.Workers.SyncLaws do
  @moduledoc """
  Mantém no acervo o texto oficial das leis. Não usa IA. Todo dia busca as que faltam e,
  às segundas, confere todas. Cada lei é um trabalho separado: se uma falhar, só ela repete.
  """
  use Oban.Worker, queue: :content, max_attempts: 5
  require Logger
  alias OneConc.Content.Laws

  @impl true
  def timeout(_job), do: :timer.minutes(3)

  @impl true
  def perform(%{args: %{"law" => id}}) do
    case Laws.fetch(id) do
      nil ->
        {:cancel, "Lei fora da lista: #{id}"}

      law ->
        with {:ok, result} <- Laws.sync(law) do
          Logger.info("#{law.name}: #{inspect(result)}")
          :ok
        end
    end
  end

  def perform(_job) do
    laws = if Date.day_of_week(Date.utc_today()) == 1, do: Laws.all(), else: Laws.missing()
    for law <- laws, do: Oban.insert!(new(%{law: law.id}, unique: [period: 6 * 3600]))
    :ok
  end
end
