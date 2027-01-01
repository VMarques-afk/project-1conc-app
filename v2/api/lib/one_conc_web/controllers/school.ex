defmodule OneConcWeb.SchoolController do
  use OneConcWeb.Controller
  alias OneConc.School
  alias OneConc.School.{Lesson, Placement, Professor}

  def show(conn, _params), do: Json.ok(conn, School.trail(conn.assigns.profile))

  def books(conn, _params), do: Json.ok(conn, %{books: School.books(conn.assigns.profile)})

  def open(conn, params) do
    profile = conn.assigns.profile

    case School.open(profile, params["subjectId"], params["topic"], params["level"]) do
      {:ok, :preparing, level} ->
        conn
        |> put_status(202)
        |> Json.ok(%{status: "preparando", level: level, level_name: Professor.name(level)})

      {:ok, lesson, progress} ->
        Json.ok(conn, %{status: "pronta", lesson: view(lesson, progress, profile.user_id)})

      error ->
        error
    end
  end

  def start_placement(conn, params) do
    with {:ok, subject_id} <- School.placement_subject(conn.assigns.profile, params["subjectId"]),
         {:ok, step} <- Placement.start(user_id(conn), subject_id),
         do: Json.ok(conn, step)
  end

  def answer_placement(conn, %{"id" => id} = params) do
    with {:ok, step} <-
           Placement.answer(user_id(conn), id, params["questionId"], params["selectedOption"]),
         do: Json.ok(conn, step)
  end

  def answer(conn, %{"id" => id, "task_id" => task_id} = params) do
    with {:ok, feedback} <- School.answer(user_id(conn), id, task_id, params["answer"]),
         do: Json.ok(conn, feedback)
  end

  def finish(conn, %{"id" => id} = params) do
    with {:ok, result} <- School.finish(conn.assigns.profile, id, params["answers"]),
         do: Json.ok(conn, result)
  end

  # O gabarito das tarefas nunca sai daqui antes da hora.
  defp view(lesson, progress, user_id) do
    content = lesson.content

    %{
      id: lesson.id,
      subject_id: lesson.subject_id,
      topic: lesson.topic,
      depth: lesson.depth,
      level: lesson.level,
      level_name: Professor.name(lesson.level),
      professor: School.professor(user_id, lesson),
      minutes: School.Pace.minutes(lesson.depth),
      title: lesson.title,
      goal: content["goal"],
      status: progress.status,
      sources: lesson.source_references,
      blocks:
        for {block, n} <- Enum.with_index(content["blocks"], 1) do
          id = "b#{n}"

          %{
            title: block["title"],
            opening: block["opening"],
            explanation: block["explanation"],
            figure: block["figure"],
            example: block["example"],
            detail: block["detail"],
            solved: block["solved"],
            pitfall: block["pitfall"],
            terms: block["terms"],
            remember: block["remember"],
            task: Lesson.public(id, block["task"]),
            feedback: School.feedback(lesson, id, progress.answers[id])
          }
        end,
      challenge: for({id, task} <- Lesson.challenge_tasks(lesson), do: Lesson.public(id, task))
    }
  end

  defp user_id(conn), do: conn.assigns.user.id
end
