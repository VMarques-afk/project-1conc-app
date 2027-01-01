defmodule OneConc.Workers.EmbedLibrary do
  @moduledoc """
  Calcula, aos poucos, o vetor de significado dos trechos que ainda não têm. O limite por
  dia deixa sobra da cota gratuita para as buscas dos alunos. Enquanto não chega a vez de um
  trecho, ele já é encontrado pelas palavras.
  """
  use Oban.Worker, queue: :content, max_attempts: 1
  import Ecto.Query
  require Logger
  alias OneConc.{AI, Repo}

  @impl true
  def timeout(_job), do: :timer.minutes(8)

  @impl true
  def perform(_job) do
    %{batch: batch, daily: daily} = Application.fetch_env!(:one_conc, :library_embeddings)

    done =
      Repo.aggregate(
        from(k in "knowledge_chunks", where: k.embedded_at >= ^midnight()),
        :count
      )

    if AI.configured?(), do: run(min(batch, daily - done))
    :ok
  end

  defp run(limit) when limit > 0 do
    # Mesma ordem de chegada das leis, que é a de prioridade.
    from(k in "knowledge_chunks",
      where: k.is_active and is_nil(k.embedding),
      order_by: [k.created_at, k.id],
      limit: ^limit,
      select: %{
        id: type(k.id, :binary_id),
        text:
          fragment(
            "? || ' ' || ? || ' ' || ?",
            k.source_reference,
            k.topic_tag,
            k.content_excerpt
          )
      }
    )
    |> Repo.all()
    |> Enum.reduce_while(0, fn row, count ->
      case AI.embed(row.text, purpose: "acervo") do
        {:ok, vector} ->
          Repo.query!(
            "update knowledge_chunks set embedding = $2::text::vector, embedded_at = now() where id = $1",
            [Ecto.UUID.dump!(row.id), vector]
          )

          {:cont, count + 1}

        {:error, reason} ->
          Logger.warning("Vetores do acervo pausados após #{count}: #{inspect(reason)}")
          {:halt, count}
      end
    end)
  end

  defp run(_limit), do: :ok

  defp midnight, do: DateTime.new!(Date.utc_today(), ~T[00:00:00.000000])
end
