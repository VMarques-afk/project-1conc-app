defmodule OneConcWeb.AgentController do
  @moduledoc "Painel do Cérebro e do Gerente, só para administradores."
  use OneConcWeb.Controller
  alias OneConc.Agents.{Agent, Brain, Classroom, Live, Manager}
  alias OneConc.Exams.{Contests, Trends}
  alias OneConc.Repo

  def index(conn, _params), do: Json.ok(conn, Brain.overview())

  def live(conn, _params), do: Json.ok(conn, Live.snapshot())

  def classroom(conn, params) do
    with {:ok, room} <- Classroom.open(params["count"]), do: Json.ok(conn, room)
  end

  def set_status(conn, %{"id" => id} = params) do
    with {:ok, agent} <- Manager.set_status(id, params["action"]),
         do: Json.ok(conn, %{status: agent.status})
  end

  def forecast(conn, %{"id" => id}) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Agent{} = agent <- Repo.get(Agent, id),
         {:ok, contest} <- Contests.fetch("concurso-" <> agent.contest_slug) do
      Json.ok(conn, Trends.forecast(contest))
    else
      _none -> {:error, :not_found}
    end
  end
end

defmodule OneConcWeb.PastExamController do
  @moduledoc "Envio e publicação de provas antigas, só para administradores."
  use OneConcWeb.Controller
  alias OneConc.Exams.PastExams

  def index(conn, _params), do: Json.ok(conn, %{items: PastExams.list()})

  def create(conn, params) do
    with {:ok, exam} <- PastExams.create(conn.assigns.user.id, params),
         do: conn |> put_status(201) |> Json.ok(%{id: exam.id, status: exam.status})
  end

  def publish(conn, %{"id" => id}) do
    with {:ok, count} <- PastExams.publish(conn.assigns.user.id, id),
         do: Json.ok(conn, %{approved: count})
  end

  def retry(conn, %{"id" => id}) do
    with {:ok, _exam} <- PastExams.retry(id), do: Json.ok(conn, %{status: "lendo"})
  end
end
