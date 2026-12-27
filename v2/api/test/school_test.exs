defmodule OneConc.SchoolTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.{School, Students}
  alias OneConc.School.{Lesson, Pace, Progress}
  alias OneConc.Study.Plan
  alias OneConc.Workers.{CreateLesson, StockLessons}

  @subject "dir-penal"
  @topic "Teoria do Crime"

  defp task(prompt, attrs \\ %{}) do
    Map.merge(
      %{
        type: "escolha",
        prompt: prompt,
        options: ["correta", "errada um", "errada dois"],
        correct: 1,
        hint: "Pense no conceito.",
        explanation: "EXPLICAÇÃO-SECRETA"
      },
      attrs
    )
  end

  defp raw_lesson do
    long = String.duplicate("O fato típico é a conduta descrita na lei penal. ", 3)

    %{
      title: "O que é crime",
      goal: "Identificar os elementos do crime.",
      blocks:
        for(
          n <- 1..5,
          do: %{
            title: "Bloco #{n}",
            explanation: long,
            example: "Exemplo.",
            task: task("Tarefa do bloco #{n}?")
          }
        ),
      challenge: [
        task("Desafio número um?"),
        task("Desafio número dois?"),
        task("Coloque as fases em ordem.", %{
          type: "ordenar",
          options: ~w(cogitação preparação execução)
        }),
        task("O crime exige conduta.", %{type: "julgar", options: []})
      ],
      summary: ["Crime é fato típico, ilícito e culpável."],
      sources: []
    }
  end

  # O conferente resolve pelo texto: "correta", a ordem das fases ou "Certo".
  defp solve(prompt, wrong_blocks) do
    tasks =
      for block <- prompt |> String.split("TAREFA ") |> tl() do
        [_, id, type] = Regex.run(~r/^(\w+) \((\w+)\)/, block)

        options =
          Map.new(Regex.scan(~r/^(\d+)\) (.+)$/m, block), fn [_, n, t] ->
            {t, String.to_integer(n)}
          end)

        answer =
          case type do
            "ordenar" -> Enum.map(~w(cogitação preparação execução), &options[&1])
            "julgar" -> [1]
            _choice -> [options["correta"]]
          end

        %{id: id, answer: answer, ambiguous: false}
      end

    %{tasks: tasks, wrongBlocks: wrong_blocks}
  end

  defp write_lessons(wrong_blocks \\ []) do
    stub_ai(fn prompt ->
      if prompt =~ "Confira com rigor esta aula",
        do: solve(prompt, wrong_blocks),
        else: raw_lesson()
    end)
  end

  defp open(profile),
    do:
      profile
      |> conn_for()
      |> post("/api/school/lessons", %{subjectId: @subject, topic: @topic})

  defp ready(profile) do
    write_lessons()
    assert %{"status" => "preparando"} = profile |> open() |> json_response(202)
    # Perguntar de novo não cria outra tarefa nem gasta a cota.
    assert %{"status" => "preparando"} = profile |> open() |> json_response(202)
    assert [job] = all_enqueued(worker: CreateLesson)
    assert :ok = perform_job(CreateLesson, job.args)
    assert %{"status" => "pronta", "lesson" => lesson} = profile |> open() |> json_response(200)
    lesson
  end

  defp answers(id),
    do: Map.new(Lesson.challenge_tasks(Repo.get!(Lesson, id)), fn {k, t} -> {k, t["answer"]} end)

  defp finish(profile, id, answers),
    do:
      profile
      |> conn_for()
      |> post("/api/school/lessons/#{id}/finish", %{answers: answers})
      |> json_response(200)

  defp answer(profile, id, task, answer),
    do:
      profile
      |> conn_for()
      |> post("/api/school/lessons/#{id}/tasks/#{task}", %{answer: answer})
      |> json_response(200)

  test "quanto menos tempo, mais curta a aula; com pouquíssimo, só o essencial" do
    choose = fn days, minutes -> Pace.choose(days, minutes, Plan.phase(days), 20) end
    assert %{depth: "rapida", fits: fits} = choose.(7, 60)
    assert fits < 20
    assert %{depth: "completa", fits: 20} = choose.(50, 60)
    assert %{depth: "detalhada", fits: 20} = choose.(90, 60)
    assert %{depth: "detalhada", fits: 20} = choose.(300, 60)
    # Quem estuda mais por dia aprofunda mais no mesmo prazo.
    assert %{depth: "rapida"} = choose.(25, 60)
    assert %{depth: "detalhada"} = choose.(25, 240)
    assert %{depth: "completa", fits: 20} = choose.(nil, 60)
  end

  test "a aula nunca traz o gabarito, e a trilha mostra o próximo passo" do
    profile = user_fixture()
    lesson = ready(profile)
    assert length(lesson["blocks"]) == 5
    assert length(lesson["challenge"]) == 4
    text = Jason.encode!(lesson)
    refute text =~ "SECRETA"
    refute text =~ "Pense no conceito"
    refute text =~ "\"answer\""

    trail = profile |> conn_for() |> get("/api/school") |> json_response(200)
    assert %{"topic" => @topic, "status" => "em_andamento"} = trail["next"]
    assert trail["pace"]["depth"] == "completa"
    assert trail["forecast"]["confidence"] == "baixa"
  end

  test "mini tarefa: erro dá dica, segundo erro explica, e não há terceira chance" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)
    [{"b1", task} | _] = Lesson.block_tasks(Repo.get!(Lesson, id))
    wrong = if task["answer"] == [1], do: [2], else: [1]

    assert %{
             "done" => false,
             "hint" => "Pense no conceito.",
             "answer" => nil,
             "explanation" => nil
           } =
             answer(profile, id, "b1", wrong)

    assert %{"done" => true, "correct" => false, "explanation" => "EXPLICAÇÃO-SECRETA"} =
             answer(profile, id, "b1", wrong)

    assert %{"correct" => false} = answer(profile, id, "b1", task["answer"])

    # O desafio não pode ser corrigido tarefa por tarefa.
    assert profile
           |> conn_for()
           |> post("/api/school/lessons/#{id}/tasks/d1", %{answer: [1]})
           |> json_response(404)

    # Outro aluno não mexe nesta aula sem abri-la.
    assert user_fixture()
           |> conn_for()
           |> post("/api/school/lessons/#{id}/tasks/b1", %{answer: [1]})
           |> json_response(404)
  end

  test "conclui com 70%, marca a revisão e aumenta o intervalo a cada acerto" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)

    for {task, t} <- Lesson.block_tasks(Repo.get!(Lesson, id)),
        do: answer(profile, id, task, t["answer"])

    assert %{"mode" => "aula", "passed" => false, "reviewAt" => nil, "tasks" => tasks} =
             finish(profile, id, %{})

    # Reprovado sabe o que errou, mas não a resposta.
    assert Enum.all?(tasks, &(&1["correct"] == false and &1["answer"] == nil))

    assert %{"mode" => "aula", "passed" => true, "score" => 1.0, "tasks" => [first | _]} =
             finish(profile, id, answers(id))

    assert first["explanation"] == "EXPLICAÇÃO-SECRETA"
    days = fn -> DateTime.diff(Repo.one!(Progress).review_at, DateTime.utc_now(), :hour) / 24 end
    assert_in_delta days.(), 1, 0.1

    assert %{"mode" => "revisao", "passed" => true} = finish(profile, id, answers(id))
    assert_in_delta days.(), 3, 0.1
    assert %{"mode" => "revisao", "passed" => false} = finish(profile, id, %{})
    assert_in_delta days.(), 1, 0.1
    assert Repo.one!(Progress).status == "concluida"

    Repo.update_all(Progress, set: [review_at: DateTime.add(DateTime.utc_now(), -1, :hour)])
    assert %{"status" => "revisar", "topic" => @topic} = trail(profile)["next"]
  end

  test "já sei: acertar o desafio pula a aula; errar não entrega nada" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)
    right = answers(id)
    partial = Map.put(right, "d1", [])

    assert %{"mode" => "ja_sei", "passed" => false, "tasks" => tasks} =
             finish(profile, id, partial)

    assert Enum.all?(tasks, &(&1["correct"] == nil and &1["answer"] == nil))
    assert %{"mode" => "ja_sei", "passed" => true} = finish(profile, id, right)
    assert %{"done" => 1} = trail(profile)
  end

  test "explicação reprovada na conferência descarta a aula, e o aluno é avisado" do
    profile = user_fixture()
    write_lessons([2])
    profile |> open() |> json_response(202)
    [job] = all_enqueued(worker: CreateLesson)
    assert {:cancel, _} = perform_job(CreateLesson, job.args)
    assert Repo.aggregate(Lesson, :count) == 0

    Repo.update_all(Oban.Job, set: [state: "cancelled", cancelled_at: DateTime.utc_now()])

    assert %{"error" => %{"code" => "lesson_unavailable"}} =
             profile |> open() |> json_response(503)
  end

  test "aula sem acentos é recusada antes de gastar a conferência" do
    stub_ai(fn prompt ->
      refute prompt =~ "Confira com rigor esta aula"

      %{raw_lesson() | goal: "Saber o que nao e crime.", title: "Investigacao e Acao: voce sabe?"}
    end)

    args = %{subject_id: @subject, topic: @topic, depth: "completa"}
    assert {:cancel, _} = perform_job(CreateLesson, args)
    assert Repo.aggregate(Lesson, :count) == 0
  end

  test "aula some quando a lei usada deixa de valer, sem apagar o que o aluno aprendeu" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)
    finish(profile, id, answers(id))

    %{rows: [[chunk]]} =
      Repo.query!(
        "insert into knowledge_chunks (subject_tag, topic_tag, source_reference, content_excerpt, is_active) values ('Penal', 'T', 'CP', 'Texto revogado.', false) returning id"
      )

    Repo.update_all(Lesson, set: [chunk_ids: [Ecto.UUID.cast!(chunk)]])
    assert %{"status" => "preparando"} = profile |> open() |> json_response(202)
    assert %{"done" => 1} = trail(profile)
  end

  test "só abre tópico do plano do aluno, e respeita o limite diário" do
    profile = user_fixture()

    assert profile
           |> conn_for()
           |> post("/api/school/lessons", %{subjectId: @subject, topic: "Inventado"})
           |> json_response(404)

    Repo.query!("insert into ai_usage (user_id, day, kind, used) values ($1, $2, 'lesson', 99)", [
      Ecto.UUID.dump!(profile.user_id),
      Date.utc_today()
    ])

    assert profile |> open() |> json_response(429)
  end

  test "adianta uma aula por vez, começando pelo próximo passo de quem tem plano" do
    assert {:cancel, _} = perform_job(StockLessons, %{})

    profile =
      user_fixture(%{onboarding_completed: true, exam_date: Date.add(Students.today(), 10)})

    assert :ok = perform_job(StockLessons, %{})
    first = trail(profile)["next"]["topic"]

    assert [%{args: %{"topic" => ^first, "depth" => "rapida", "stock" => true}}] =
             all_enqueued(worker: CreateLesson)

    assert :ok = perform_job(StockLessons, %{})
    assert length(all_enqueued(worker: CreateLesson)) == 2
  end

  test "tarefa malformada é recusada" do
    build = fn attrs ->
      "Pergunta de teste?"
      |> task(attrs)
      |> Jason.encode!()
      |> Jason.decode!()
      |> Lesson.build_task()
    end

    assert %{"answer" => [_]} = build.(%{})
    assert build.(%{correct: 9}) == nil
    assert build.(%{options: ["a", "a"]}) == nil
    assert build.(%{type: "julgar", correct: 3}) == nil
    assert build.(%{type: "redacao"}) == nil

    assert %{"options" => options, "answer" => order} =
             build.(%{type: "ordenar", options: ~w(um dois tres)})

    assert Enum.map(order, &Enum.at(options, &1 - 1)) == ~w(um dois tres)
    refute order == [1, 2, 3]
  end

  test "tutor desligado recusa sem gastar IA, e o site fica sabendo" do
    Application.put_env(:one_conc, :tutor_enabled, false)
    on_exit(fn -> Application.put_env(:one_conc, :tutor_enabled, true) end)
    profile = user_fixture()

    assert %{"error" => %{"code" => "tutor_disabled"}} =
             profile |> conn_for() |> post("/api/tutor", %{message: "Oi"}) |> json_response(503)

    assert %{"tutorEnabled" => false} =
             profile |> conn_for() |> get("/api/me") |> json_response(200)
  end

  defp trail(profile), do: profile |> conn_for() |> get("/api/school") |> json_response(200)

  test "revisão encurta com a prova perto" do
    hours = DateTime.diff(School.review_at(4, 8), DateTime.utc_now(), :hour)
    assert hours in 47..48
  end
end
