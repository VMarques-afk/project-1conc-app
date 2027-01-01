defmodule OneConc.Workers.SyncLaws do
  @moduledoc """
  Mantém no acervo o texto oficial das leis e as teses do STJ. Não usa IA. Todo dia busca o que
  falta e, às segundas, confere tudo. Cada lei é um trabalho separado: se uma falhar, só ela repete.
  """
  use Oban.Worker, queue: :content, max_attempts: 5
  require Logger
  import Ecto.Query
  alias OneConc.Content.{Laws, Precedents}
  alias OneConc.Repo

  @impl true
  def timeout(_job), do: :timer.minutes(3)

  @impl true
  def perform(%{args: %{"source" => "stj"}}) do
    with {:ok, result} <- Precedents.sync() do
      Logger.info("Teses do STJ: #{inspect(result)}")
      :ok
    end
  end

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
    monday? = Date.day_of_week(Date.utc_today()) == 1
    laws = if monday?, do: Laws.all(), else: Laws.missing()
    for law <- laws, do: Oban.insert!(new(%{law: law.id}, unique: [period: 6 * 3600]))

    if monday? or not precedents?(),
      do: Oban.insert!(new(%{source: "stj"}, unique: [period: 6 * 3600]))

    :ok
  end

  defp precedents?,
    do: Repo.exists?(from k in "knowledge_chunks", where: k.law_id == ^Precedents.id())
end
