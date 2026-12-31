defmodule OneConcWeb.HealthController do
  @moduledoc "Usado pela AWS para trocar máquinas com problema."
  use OneConcWeb.Controller

  def live(conn, _params), do: json(conn, %{status: "ok"})

  def ready(conn, _params) do
    case OneConc.Repo.query("select 1", [], timeout: 2_000) do
      {:ok, _result} -> json(conn, %{status: "ok"})
      {:error, _error} -> conn |> put_status(503) |> json(%{status: "database_unavailable"})
    end
  end
end

defmodule OneConcWeb.SessionController do
  @moduledoc "Entrada só com o e-mail. Sem cadastro, ou fora do ambiente local, o site usa o link."
  use OneConcWeb.Controller

  def create(conn, params) do
    case OneConc.Auth.email_login(params["email"]) do
      {:ok, id, token} -> Json.ok(conn, %{registered: true, user_id: id, token: token})
      :not_registered -> Json.ok(conn, %{registered: false})
    end
  end
end

defmodule OneConcWeb.StudentController do
  use OneConcWeb.Controller
  alias OneConc.Catalog.Blueprints
  alias OneConc.{Exams, Progress, Students}
  alias OneConcWeb.Views

  def me(conn, _params), do: Json.ok(conn, me_payload(conn.assigns.profile, conn.assigns.user))

  def update_profile(conn, params) do
    attrs = %{
      "full_name" => params["name"],
      "area" => params["area"],
      "target_concurso" => params["targetConcurso"],
      "board" => params["board"],
      "level" => params["level"],
      "selected_subjects" => params["selectedSubjects"],
      "onboarding_completed" => params["onboardingCompleted"],
      "target_contest" => params["targetContest"],
      "exam_date" => params["examDate"],
      "daily_minutes" => params["dailyMinutes"]
    }

    # Campos ausentes mantêm o valor atual.
    attrs = Map.reject(attrs, fn {_key, value} -> is_nil(value) end)

    # Texto vazio limpa a escolha.
    attrs =
      Map.new(attrs, fn
        {key, ""} when key in ["target_contest", "exam_date"] -> {key, nil}
        pair -> pair
      end)

    case Students.update_profile(conn.assigns.profile, attrs) do
      {:ok, profile} -> Json.ok(conn, me_payload(profile, conn.assigns.user))
      {:error, changeset} -> Json.error(conn, changeset)
    end
  end

  def set_mark(conn, %{"kind" => kind, "item_id" => item_id} = params) do
    with :ok <- Students.set_mark(conn.assigns.user.id, kind, item_id, params["marked"] == true),
         do: Json.ok(conn, %{saved: true})
  end

  def progress(conn, _params) do
    %{report: report, cards: cards} = Progress.overview(conn.assigns.profile)

    Json.ok(conn, %{
      subjects: report.subject_states,
      next_batch: report.next_batch_plan,
      cards: cards
    })
  end

  defp me_payload(profile, user) do
    results = Exams.latest_results(profile.user_id)
    marks = Students.marks(profile.user_id)

    %{
      user_id: profile.user_id,
      name: profile.full_name,
      email: user.email,
      area: profile.area,
      target_concurso: profile.target_concurso,
      board: profile.board,
      level: profile.level,
      selected_subjects: profile.selected_subjects,
      onboarding_completed: profile.onboarding_completed,
      diagnostic_completed: profile.diagnostic_completed,
      streak_days: Students.streak_days(profile.user_id),
      integrity_score: profile.integrity_score,
      is_admin: user.admin?,
      tutor_enabled: OneConc.AI.Tutor.enabled?(),
      completed_material_ids: Map.get(marks, "material", []),
      reviewed_error_ids: Map.get(marks, "erro", []),
      area_subjects:
        for(
          s <- Blueprints.for_area(profile.area, profile.board).subjects,
          do: Map.take(s, [:id, :name])
        ),
      penalties: Enum.map(Exams.penalties(profile.user_id), &Views.penalty/1),
      exam_results: Map.new(results, &{&1.slot_id, Views.result(&1)})
    }
  end
end

defmodule OneConcWeb.ExamController do
  use OneConcWeb.Controller
  alias OneConc.Exams
  alias OneConc.Exams.{Contests, Slots}
  alias OneConcWeb.Views

  def index(conn, _params) do
    profile = conn.assigns.profile

    Json.ok(conn, %{
      exams: Slots.list(profile.area, profile.board),
      contests: Enum.map(Contests.list(profile.area), &Map.delete(&1, :subjects))
    })
  end

  def create(conn, params) do
    with {:ok, attempt} <- Exams.open(conn.assigns.profile, params["slotId"]),
         do: conn |> put_status(201) |> Json.ok(Views.attempt(Exams.with_questions(attempt)))
  end

  def show(conn, %{"id" => id}) do
    with {:ok, attempt} <- Exams.fetch(user_id(conn), id), do: render_attempt(conn, attempt)
  end

  def start(conn, %{"id" => id}) do
    with {:ok, attempt} <- Exams.start(user_id(conn), id), do: render_attempt(conn, attempt)
  end

  def answer(conn, %{"id" => id, "question_id" => question_id} = params) do
    with {:ok, _attempt} <- Exams.answer(user_id(conn), id, question_id, params),
         do: Json.ok(conn, %{saved: true})
  end

  def submit(conn, %{"id" => id} = params) do
    answers = params["answers"] |> List.wrap() |> Enum.filter(&is_map/1)

    with {:ok, attempt} <- Exams.submit(user_id(conn), id, answers),
         do: Json.ok(conn, Views.result(Exams.with_questions(attempt)))
  end

  def abandon(conn, %{"id" => id}) do
    with {:ok, attempt} <- Exams.abandon(user_id(conn), id),
         do: Json.ok(conn, %{penalty_points: attempt.penalty_points})
  end

  def result(conn, %{"id" => id}) do
    with {:ok, attempt} <- Exams.fetch(user_id(conn), id) do
      if attempt.status == "concluida",
        do: Json.ok(conn, Views.result(Exams.with_questions(attempt))),
        else: {:error, :invalid_state}
    end
  end

  defp render_attempt(conn, attempt),
    do: Json.ok(conn, Views.attempt(Exams.with_questions(attempt)))

  defp user_id(conn), do: conn.assigns.user.id
end

defmodule OneConcWeb.StudyController do
  use OneConcWeb.Controller
  alias OneConc.Study

  def show(conn, _params), do: Json.ok(conn, Study.overview(conn.assigns.profile))

  def plan(conn, params) do
    with {:ok, plan} <- Study.program(conn.assigns.profile, params["contest"]),
         do: Json.ok(conn, plan)
  end

  def cards(conn, params),
    do: Json.ok(conn, %{items: Study.deck(conn.assigns.profile, params["subjectId"])})

  def rate(conn, %{"id" => id} = params) do
    with {:ok, result} <- Study.rate_card(conn.assigns.profile, id, params["rating"]),
         do: Json.ok(conn, result)
  end

  def add_time(conn, params) do
    with :ok <- Study.add_time(conn.assigns.profile, params["subjectId"], params["seconds"]),
         do: Json.ok(conn, %{saved: true})
  end
end

defmodule OneConcWeb.ContentController do
  use OneConcWeb.Controller
  alias OneConc.Catalog
  alias OneConc.Content.Knowledge

  def editais(conn, _params),
    do: Json.ok(conn, %{items: Catalog.editais(conn.assigns.profile.area)})

  def journal(conn, _params),
    do: Json.ok(conn, %{items: Catalog.journal(conn.assigns.profile.area)})

  def library(conn, _params),
    do: Json.ok(conn, %{items: Knowledge.list_for_area(conn.assigns.profile.area)})
end

defmodule OneConcWeb.TutorController do
  use OneConcWeb.Controller

  def create(conn, params) do
    with {:ok, reply} <-
           OneConc.AI.Tutor.reply(
             conn.assigns.profile,
             params["message"],
             params["screen"]
           ),
         do: Json.ok(conn, reply)
  end

  def index(conn, _params) do
    items =
      for message <- OneConc.AI.Tutor.history(conn.assigns.user.id),
          do: Map.take(message, ~w(id sender text sources inserted_at)a)

    Json.ok(conn, %{items: items})
  end

  def delete(conn, _params) do
    OneConc.AI.Tutor.clear(conn.assigns.user.id)
    Json.ok(conn, %{ok: true})
  end
end

defmodule OneConcWeb.EssayController do
  use OneConcWeb.Controller
  alias OneConc.Essays

  def proposal(conn, params) do
    with {:ok, essay} <- Essays.propose(conn.assigns.profile, params["subjectId"]),
         do: Json.ok(conn, %{id: essay.id, proposal: essay.proposal})
  end

  def transcribe(conn, params) do
    with {:ok, result} <-
           Essays.transcribe(conn.assigns.user.id, params["image"], params["mimeType"]),
         do: Json.ok(conn, result)
  end

  def evaluate(conn, %{"id" => id} = params) do
    with {:ok, essay} <- Essays.evaluate(conn.assigns.profile, id, params),
         do: Json.ok(conn, essay.evaluation)
  end
end

defmodule OneConcWeb.AdminController do
  use OneConcWeb.Controller
  alias OneConc.Catalog.Blueprints
  alias OneConc.Content.Reviews
  alias OneConc.Exams
  alias OneConcWeb.Views

  def reviews(conn, _params) do
    Json.ok(conn, %{items: Enum.map(Reviews.pending(), &Views.review/1)})
  end

  def approve_review(conn, %{"id" => id} = params) do
    with {:ok, _review} <-
           Reviews.approve(admin_id(conn), id, params["payload"], params["supersededIds"]),
         do: Json.ok(conn, %{status: "aprovada"})
  end

  def reject_review(conn, %{"id" => id}) do
    with {:ok, _review} <- Reviews.reject(admin_id(conn), id),
         do: Json.ok(conn, %{status: "rejeitada"})
  end

  def questions(conn, params) do
    status = if params["status"] == "verificada_auto", do: "verificada_auto", else: "pendente"

    Json.ok(conn, %{
      items: status |> Exams.list_questions() |> Enum.map(&Views.admin_question/1),
      subjects: Blueprints.all_subjects()
    })
  end

  def approve_question(conn, %{"id" => id} = params) do
    with {:ok, _question} <- Exams.approve_question(admin_id(conn), id, params["subjectId"]),
         do: Json.ok(conn, %{status: "aprovada"})
  end

  def reject_question(conn, %{"id" => id}) do
    with {:ok, _question} <- Exams.reject_question(admin_id(conn), id),
         do: Json.ok(conn, %{status: "rejeitada"})
  end

  defp admin_id(conn), do: conn.assigns.user.id
end
