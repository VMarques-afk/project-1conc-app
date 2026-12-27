defmodule OneConcWeb.SchoolController do
  use OneConcWeb.Controller
  alias OneConc.School
  alias OneConc.School.Lesson

  def show(conn, _params), do: Json.ok(conn, School.trail(conn.assigns.profile))

  def open(conn, params) do
    case School.open(conn.assigns.profile, params["subjectId"], params["topic"]) do
      {:ok, :preparing} ->
        conn |> put_status(202) |> Json.ok(%{status: "preparando"})

      {:ok, lesson, progress} ->
        Json.ok(conn, %{status: "pronta", lesson: view(lesson, progress)})

      error ->
        error
    end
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
  defp view(lesson, progress) do
    content = lesson.content
    tasks = Map.new(Lesson.block_tasks(lesson))

    %{
      id: lesson.id,
      subject_id: lesson.subject_id,
      topic: lesson.topic,
      depth: lesson.depth,
      minutes: School.Pace.minutes(lesson.depth),
      title: lesson.title,
      goal: content["goal"],
      status: progress.status,
      sources: lesson.source_references,
      blocks:
        for {block, n} <- Enum.with_index(content["blocks"], 1) do
          id = "b#{n}"
          task = tasks[id]

          %{
            title: block["title"],
            explanation: block["explanation"],
            example: block["example"],
            task: task && public(id, task),
            feedback:
              if(task && progress.answers[id],
                do: School.feedback(task, progress.answers[id])
              )
          }
        end,
      challenge: for({id, task} <- Lesson.challenge_tasks(lesson), do: public(id, task))
    }
  end

  defp public(id, task),
    do: %{id: id, type: task["type"], prompt: task["prompt"], options: task["options"]}

  defp user_id(conn), do: conn.assigns.user.id
end
