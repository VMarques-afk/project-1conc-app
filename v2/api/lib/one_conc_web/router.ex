defmodule OneConcWeb.Router do
  use Phoenix.Router, helpers: false

  import Phoenix.Controller, only: [accepts: 2]

  pipeline :api do
    plug :accepts, ["json"]
    plug OneConcWeb.Plugs.SecurityHeaders
  end

  pipeline :authenticated do
    plug OneConcWeb.Plugs.Authenticate
  end

  pipeline :admin do
    plug OneConcWeb.Plugs.RequireAdmin
  end

  scope "/health", OneConcWeb do
    pipe_through :api
    get "/live", HealthController, :live
    get "/ready", HealthController, :ready
  end

  scope "/api", OneConcWeb do
    pipe_through :api
    post "/auth/email", SessionController, :create
  end

  scope "/api", OneConcWeb do
    pipe_through [:api, :authenticated]

    get "/me", StudentController, :me
    put "/me/profile", StudentController, :update_profile
    put "/me/marks/:kind/:item_id", StudentController, :set_mark
    get "/progress", StudentController, :progress

    get "/study", StudyController, :show
    get "/study/plan", StudyController, :plan
    post "/study/time", StudyController, :add_time
    get "/study/cards", StudyController, :cards
    put "/study/cards/:id", StudyController, :rate

    get "/school", SchoolController, :show
    get "/school/books", SchoolController, :books
    post "/school/placements", SchoolController, :start_placement
    post "/school/placements/:id/answers", SchoolController, :answer_placement
    post "/school/lessons", SchoolController, :open
    post "/school/lessons/:id/tasks/:task_id", SchoolController, :answer
    post "/school/lessons/:id/finish", SchoolController, :finish

    get "/exams", ExamController, :index
    post "/exams", ExamController, :create
    get "/attempts/:id", ExamController, :show
    post "/attempts/:id/start", ExamController, :start
    put "/attempts/:id/answers/:question_id", ExamController, :answer
    post "/attempts/:id/submit", ExamController, :submit
    post "/attempts/:id/abandon", ExamController, :abandon
    get "/attempts/:id/result", ExamController, :result

    get "/editais", ContentController, :editais
    get "/journal", ContentController, :journal
    get "/library", ContentController, :library

    get "/tutor", TutorController, :index
    post "/tutor", TutorController, :create
    delete "/tutor", TutorController, :delete
    post "/essays/proposal", EssayController, :proposal
    post "/essays/transcribe", EssayController, :transcribe
    post "/essays/:id/evaluate", EssayController, :evaluate
  end

  scope "/api/admin", OneConcWeb do
    pipe_through [:api, :authenticated, :admin]

    get "/reviews", AdminController, :reviews
    post "/reviews/:id/approve", AdminController, :approve_review
    post "/reviews/:id/reject", AdminController, :reject_review
    get "/questions", AdminController, :questions
    post "/questions/:id/approve", AdminController, :approve_question
    post "/questions/:id/reject", AdminController, :reject_question

    get "/live", AgentController, :live
    post "/classroom", AgentController, :classroom
    get "/agents", AgentController, :index
    post "/agents/:id/status", AgentController, :set_status
    get "/agents/:id/forecast", AgentController, :forecast
    get "/past-exams", PastExamController, :index
    post "/past-exams", PastExamController, :create
    post "/past-exams/:id/publish", PastExamController, :publish
    post "/past-exams/:id/retry", PastExamController, :retry
  end
end
