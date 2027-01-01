defmodule OneConc.Workers.CreateLesson do
  @moduledoc "Escreve uma aula que ainda não existe."
  use Oban.Worker,
    queue: :lessons,
    max_attempts: 1,
    unique: [
      period: :infinity,
      states: [:available, :scheduled, :executing],
      keys: [:subject_id, :topic, :depth, :level]
    ]

  require Logger
  alias OneConc.Catalog.Blueprints
  alias OneConc.School
  alias OneConc.School.{Books, Writer}

  @impl true
  def timeout(_job), do: :timer.minutes(14)

  @impl true
  def perform(%{args: %{"subject_id" => id, "topic" => topic, "depth" => depth} = args}) do
    subject = Blueprints.subject(id) || Books.base_subject(id)
    level = args["level"] || 1
    purpose = if args["stock"], do: "aulas_estoque", else: "aulas"

    if School.find(id, topic, depth, level) do
      :ok
    else
      case Writer.write(subject, topic, depth, level, purpose) do
        {:ok, lesson} ->
          Logger.info("Aula criada: #{subject.name}, #{lesson.title}")
          :ok

        {:error, reason} ->
          Logger.warning("Aula não criada (#{subject.name}): #{inspect(reason)}")
          {:cancel, "aula não criada"}
      end
    end
  end
end

defmodule OneConc.Workers.StockLessons do
  @moduledoc """
  Adianta aulas, `batch` por vez, dentro da verba: primeiro as próximas da trilha de cada aluno real,
  depois as que os alunos virtuais encontrariam nos planos de todos os concursos.
  """
  use Oban.Worker, queue: :maintenance, max_attempts: 1
  import Ecto.Query
  alias OneConc.Agents.VirtualStudent
  alias OneConc.AI
  alias OneConc.{Repo, School, Students}
  alias OneConc.School.Professor
  alias OneConc.Workers.CreateLesson

  @ahead 3

  @impl true
  def perform(_job) do
    %{daily: daily, batch: batch} = Application.fetch_env!(:one_conc, :lesson_stock)

    # Nunca mais de `batch` ao mesmo tempo: a fila `lessons` tem uma vaga a mais, que fica livre
    # para o aluno que está esperando.
    created =
      if AI.configured?() and AI.Spend.background_room?(),
        do: create(min(batch - unfinished(), daily - today())),
        else: 0

    if created > 0, do: :ok, else: {:cancel, "nenhuma aula a adiantar"}
  end

  # Cada aula agendada deixa de ser a próxima, e a busca seguinte encontra outra.
  defp create(room) when room > 0 do
    case next_missing() || VirtualStudent.next_chapter() do
      nil ->
        0

      args ->
        args |> Map.put(:stock, true) |> CreateLesson.new() |> Oban.insert!()
        1 + create(room - 1)
    end
  end

  defp create(_no_room), do: 0

  defp unfinished do
    worker = inspect(CreateLesson)

    Repo.aggregate(
      from(j in Oban.Job,
        where: j.worker == ^worker and j.state in ["available", "scheduled", "executing"]
      ),
      :count
    )
  end

  defp next_missing do
    from(p in Students.Profile, where: p.onboarding_completed, order_by: [desc: p.updated_at])
    |> Repo.all()
    |> Enum.find_value(fn profile ->
      trail = School.trail(profile)

      trail.topics
      |> Enum.filter(&(&1.status in ~w(nova avancar em_andamento)))
      |> Enum.take(@ahead)
      |> Enum.find_value(fn topic ->
        args = %{
          subject_id: topic.subject_id,
          topic: topic.topic,
          depth: trail.pace.depth,
          # Enquanto o aluno estuda um nível, o seguinte já vai sendo escrito.
          level: if(topic.status == "em_andamento", do: topic.level + 1, else: topic.level)
        }

        # Uma tentativa recente, mesmo com falha, dá a vez para a próxima aula.
        if args.level <= if(trail.pace.levels == 1, do: topic.level, else: Professor.top()) and
             School.ready(args.subject_id, args.topic, args.depth, args.level) == nil and
             School.last_job(args) == nil,
           do: args
      end)
    end)
  end

  defp today do
    midnight = DateTime.new!(Date.utc_today(), ~T[00:00:00.000000])
    worker = inspect(CreateLesson)

    Repo.aggregate(
      from(j in Oban.Job,
        where: j.worker == ^worker and j.inserted_at >= ^midnight,
        where: fragment("? @> '{\"stock\": true}'", j.args)
      ),
      :count
    )
  end
end
