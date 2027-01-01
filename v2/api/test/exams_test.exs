defmodule OneConc.ExamsTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.Exams.{Assembly, Attempt, Question, Scoring}
  alias OneConc.Workers.{ExpireAttempts, PrepareExam, StockQuestions}

  defp open(profile, slot),
    do: profile |> conn_for() |> post("/api/exams", %{slotId: slot}) |> json_response(201)

  defp start(profile, slot) do
    %{"id" => id} = open(profile, slot)
    profile |> conn_for() |> post("/api/attempts/#{id}/start") |> json_response(200)
  end

  defp answers(questions, option),
    do:
      for(
        q <- questions,
        do: %{questionId: q["id"], selectedOption: option, timeSpentMs: 30_000, optionSwitches: 0}
      )

  defp age(id, seconds) do
    past = DateTime.add(DateTime.utc_now(), -seconds, :second)

    Repo.update_all(from(a in Attempt, where: a.id == ^id),
      set: [deadline_at: past, started_at: DateTime.add(past, -1500, :second)]
    )
  end

  test "fluxo completo: sem gabarito durante a prova, nota e motor no servidor" do
    seed_questions("direito", "FGV", 6)
    profile = user_fixture()

    opened = open(profile, "diagnostico-direito")
    assert %{"status" => "pronta", "questions" => []} = opened

    attempt = start(profile, "diagnostico-direito")
    assert length(attempt["questions"]) == 10
    refute Jason.encode!(attempt) =~ ~r/correct|SECRETO|commentary/i

    {right, rest} = Enum.split(attempt["questions"], 6)
    {wrong, [blank]} = Enum.split(rest, 3)
    [first | _] = right

    assert profile
           |> conn_for()
           |> put("/api/attempts/#{attempt["id"]}/answers/#{first["id"]}", %{
             selectedOption: "C",
             timeSpentMs: 30_000,
             optionSwitches: 1
           })
           |> json_response(200)

    # Recarregar a página devolve as respostas salvas.
    resumed = profile |> conn_for() |> get("/api/attempts/#{attempt["id"]}") |> json_response(200)
    assert Enum.find(resumed["questions"], &(&1["id"] == first["id"]))["selectedOption"] == "C"

    body = %{answers: answers(tl(right), "C") ++ answers(wrong, "A")}

    result =
      profile
      |> conn_for()
      |> post("/api/attempts/#{attempt["id"]}/submit", body)
      |> json_response(200)

    assert %{"correctCount" => 6, "wrongCount" => 3, "blankCount" => 1, "scorePercent" => 60.0} =
             result

    assert length(result["wrongDiagnoses"]) == 4

    assert Enum.find(result["wrongDiagnoses"], &(&1["questionId"] == blank["id"]))["errorType"] ==
             "Em Branco"

    # Reenviar não muda a nota nem duplica dados no motor.
    again =
      profile
      |> conn_for()
      |> post("/api/attempts/#{attempt["id"]}/submit", %{answers: answers(wrong, "C")})
      |> json_response(200)

    assert again["scorePercent"] == 60.0
    assert Repo.aggregate("user_attempt_telemetry", :count) == 10

    me = profile |> conn_for() |> get("/api/me") |> json_response(200)
    assert me["diagnosticCompleted"] and me["streakDays"] == 1
    assert me["examResults"]["diagnostico-direito"]["scorePercent"] == 60.0

    progress = profile |> conn_for() |> get("/api/progress") |> json_response(200)
    assert progress["subjects"] |> Enum.map(& &1["answeredCount"]) |> Enum.sum() == 9
    assert length(progress["cards"]) >= 4
  end

  test "a prova orientativa é montada pelo plano do motor adaptativo" do
    seed_questions("ti", "FGV", 15)
    profile = user_fixture(%{area: "ti"})
    plan = OneConc.Progress.report(profile, 15).next_batch_plan
    attempt = start(profile, "orientativa-ti")

    expected = plan |> Map.new(&{&1.subject_name, &1.question_count})
    assert Enum.frequencies_by(attempt["questions"], & &1["subject"]) == expected
  end

  test "Cebraspe oficial usa Certo/Errado e cada erro anula um acerto" do
    seed_questions("policial", "CEBRASPE", 12)
    profile = user_fixture(%{area: "policial", board: "CEBRASPE", integrity_score: 90})
    attempt = start(profile, "oficial-policial")
    assert length(attempt["questions"]) == 30
    assert Enum.map(hd(attempt["questions"])["options"], & &1["id"]) == ["C", "E"]

    {right, wrong} = Enum.split(attempt["questions"], 20)
    body = %{answers: answers(right, "C") ++ answers(wrong, "E")}

    result =
      profile
      |> conn_for()
      |> post("/api/attempts/#{attempt["id"]}/submit", body)
      |> json_response(200)

    assert result["scorePercent"] == 33.3
    assert Repo.reload!(profile).integrity_score == 93
  end

  test "questão sem disciplina só é aprovada com classificação, e então entra na prova" do
    [question | _] = seed_questions("direito", "FGV", 1)

    question
    |> Ecto.Changeset.change(area: nil, subject_id: nil, review_status: "pendente")
    |> Repo.update!()

    admin = user_fixture()
    path = "/api/admin/questions/#{question.id}/approve"
    listed = admin |> admin_conn() |> get("/api/admin/questions") |> json_response(200)
    assert [%{"subjectId" => nil}] = listed["items"]
    assert %{"id" => _, "name" => _, "area" => _} = hd(listed["subjects"])

    assert admin |> admin_conn() |> post(path, %{}) |> json_response(422)
    assert admin |> admin_conn() |> post(path, %{subjectId: "inventada"}) |> json_response(422)
    assert Repo.reload!(question).review_status == "pendente"

    assert admin |> admin_conn() |> post(path, %{subjectId: "dir-penal"}) |> json_response(200)

    assert %{area: "direito", subject_id: "dir-penal", review_status: "aprovada"} =
             Repo.reload!(question)
  end

  test "nota líquida nunca é negativa" do
    assert Scoring.summarize([true, false, false], 1.0).score_percent == 0.0
    assert Scoring.summarize([true, false, nil, nil], 0.0).score_percent == 25.0
  end

  test "abandonar prova oficial tira 15 pontos; antes de começar, nada" do
    seed_questions("direito", "FGV", 8)
    profile = user_fixture()

    %{"id" => id} = open(profile, "oficial-direito")

    assert profile |> conn_for() |> post("/api/attempts/#{id}/abandon") |> json_response(200) ==
             %{"penaltyPoints" => 0}

    %{"id" => id} = start(profile, "oficial-direito")

    assert profile |> conn_for() |> post("/api/attempts/#{id}/abandon") |> json_response(200) ==
             %{"penaltyPoints" => 15}

    assert Repo.reload!(profile).integrity_score == 85
    assert profile |> conn_for() |> post("/api/attempts/#{id}/submit") |> json_response(409)

    assert [%{"penaltyPoints" => -15}] =
             (profile |> conn_for() |> get("/api/me") |> json_response(200))["penalties"]
  end

  test "tempo esgotado: recusa respostas e corrige sozinho com o que foi salvo" do
    seed_questions("direito", "FGV", 6)
    profile = user_fixture()
    attempt = start(profile, "diagnostico-direito")
    [question | _] = attempt["questions"]
    path = "/api/attempts/#{attempt["id"]}/answers/#{question["id"]}"

    assert profile
           |> conn_for()
           |> put(path, %{selectedOption: "C", timeSpentMs: 1000})
           |> json_response(200)

    age(attempt["id"], 60)

    assert %{"error" => %{"code" => "time_is_up"}} =
             profile |> conn_for() |> put(path, %{selectedOption: "A"}) |> json_response(409)

    assert :ok = perform_job(ExpireAttempts, %{})

    assert %{status: "concluida", correct_count: 1, blank_count: 9, elapsed_seconds: 1500} =
             Repo.get!(Attempt, attempt["id"])
  end

  test "entregar depois do prazo ignora as respostas enviadas junto" do
    seed_questions("direito", "FGV", 6)
    profile = user_fixture()
    attempt = start(profile, "diagnostico-direito")
    age(attempt["id"], 60)

    result =
      profile
      |> conn_for()
      |> post("/api/attempts/#{attempt["id"]}/submit", %{
        answers: answers(attempt["questions"], "C")
      })
      |> json_response(200)

    assert result["correctCount"] == 0
  end

  test "iniciar de novo não reinicia o cronômetro e só há uma prova aberta por tipo" do
    seed_questions("direito", "FGV", 6)
    profile = user_fixture()
    first = start(profile, "diagnostico-direito")
    second = start(profile, "diagnostico-direito")
    assert {first["id"], first["deadlineAt"]} == {second["id"], second["deadlineAt"]}
  end

  test "recusa alternativa inexistente e questão de outra prova" do
    seed_questions("direito", "FGV", 6)
    profile = user_fixture()
    attempt = start(profile, "diagnostico-direito")
    base = "/api/attempts/#{attempt["id"]}/answers"

    assert profile
           |> conn_for()
           |> put("#{base}/#{hd(attempt["questions"])["id"]}", %{selectedOption: "Z"})
           |> json_response(422)

    assert profile
           |> conn_for()
           |> put("#{base}/#{Ecto.UUID.generate()}", %{selectedOption: "A"})
           |> json_response(422)
  end

  test "a distribuição por peso sempre fecha o total" do
    for area <- ~w(direito policial ti), total <- [1, 10, 15, 20, 30] do
      subjects = OneConc.Catalog.Blueprints.for_area(area, "FGV").subjects
      assert subjects |> Assembly.allocate(total) |> Enum.map(&elem(&1, 1)) |> Enum.sum() == total
    end
  end

  describe "geração por IA" do
    # Elabora questões cujo texto da alternativa certa é "correta"; o conferente a encontra.
    defp ai_stub(verdict) do
      counter = :counters.new(1, [])

      stub_ai(fn prompt ->
        if prompt =~ "Resolva cada questão" do
          answers =
            for block <- String.split(prompt, "QUESTÃO ") |> tl(),
                {number, _} = Integer.parse(block) do
              [_, letter] = Regex.run(~r/([A-E])\) correta/, block)
              verdict.(number, letter)
            end

          %{answers: answers}
        else
          [_, count] = Regex.run(~r/exatamente (\d+) questões/, prompt)

          questions =
            for _ <- 1..String.to_integer(count) do
              :counters.add(counter, 1, 1)

              %{
                topic: "inexistente",
                statement:
                  "Enunciado inédito número #{:counters.get(counter, 1)} com tamanho suficiente.",
                options:
                  for(
                    {id, text} <-
                      Enum.zip(~w(A B C D E), ~w(correta errada1 errada2 errada3 errada4)),
                    do: %{id: id, text: text}
                  ),
                correctOptionId: "A",
                commentary: "Porque sim.",
                sources: []
              }
            end

          %{questions: questions}
        end
      end)
    end

    test "banco vazio: prepara em segundo plano, confere e libera a prova" do
      ai_stub(fn number, letter -> %{number: number, answer: letter, ambiguous: false} end)
      profile = user_fixture()
      assert %{"status" => "preparando", "id" => id} = open(profile, "diagnostico-direito")
      assert_enqueued(worker: PrepareExam, args: %{attempt_id: id})
      assert :ok = perform_job(PrepareExam, %{attempt_id: id})

      assert %{"status" => "pronta", "questionCount" => 10} =
               profile |> conn_for() |> get("/api/attempts/#{id}") |> json_response(200)

      questions = Repo.all(Question)
      assert Enum.all?(questions, &(&1.origin == "ia" and &1.review_status == "verificada_auto"))

      # O embaralhamento preserva o gabarito.
      for q <- questions,
          do:
            assert(
              Enum.find(q.options, &(&1["id"] == hd(q.correct_option_ids)))["text"] == "correta"
            )
    end

    test "questão reprovada na conferência não entra no banco, e o aluno é avisado" do
      ai_stub(fn number, letter -> %{number: number, answer: letter, ambiguous: true} end)
      profile = user_fixture()
      %{"id" => id} = open(profile, "diagnostico-direito")
      assert :ok = perform_job(PrepareExam, %{attempt_id: id})
      assert Repo.aggregate(Question, :count) == 0

      assert %{"status" => "falhou", "errorMessage" => message} =
               profile |> conn_for() |> get("/api/attempts/#{id}") |> json_response(200)

      assert message =~ "Tente novamente"
      assert %{"status" => "preparando"} = open(profile, "diagnostico-direito")
    end

    test "IA fora do ar com banco parcial: usa o que existe" do
      stub_ai(fn _ -> {:status, 503} end)
      seed_questions("direito", "FGV", 1)
      profile = user_fixture()
      %{"id" => id} = open(profile, "diagnostico-direito")
      assert :ok = perform_job(PrepareExam, %{attempt_id: id})

      assert %{"status" => "pronta", "questionCount" => 8} =
               profile |> conn_for() |> get("/api/attempts/#{id}") |> json_response(200)
    end
  end

  describe "banco de questões" do
    defp insert_contest(subjects, attrs \\ %{}) do
      row = %{
        slug: "orgao-teste",
        title: "Técnico",
        organ: "Órgão Teste",
        board: "Cebraspe",
        exam_year: 2026,
        status: "aberto",
        content_hash: "hash-teste",
        category_track: "policial",
        blueprint_json: %{"subjects" => subjects, "questionFormat" => "multiple_choice_5"}
      }

      Repo.insert_all("catalog_exam_editais", [Map.merge(row, attrs)])
    end

    test "falta pequena é completada na hora, sem esperar a IA" do
      seed_questions("direito", "FGV", 6)
      # O diagnóstico pede uma questão de Ética, e não há nenhuma.
      Repo.delete_all(from q in Question, where: q.subject_id == "dir-etica-oab")
      attempt = open(user_fixture(), "diagnostico-direito")
      assert %{"status" => "pronta", "questionCount" => 10} = attempt
    end

    test "concurso publicado vira prova com as disciplinas e os pesos do edital" do
      seed_questions("policial", "FGV", 20)

      insert_contest([
        %{"name" => "Legislação de Trânsito (CTB)", "weightPercent" => 60},
        %{"name" => "Raciocínio Lógico", "weightPercent" => 40}
      ])

      # O aluno é de outra área, e mesmo assim pode fazer a prova.
      profile = user_fixture()
      listed = profile |> conn_for() |> get("/api/exams") |> json_response(200)
      assert [%{"id" => "concurso-orgao-teste", "organ" => "Órgão Teste"}] = listed["contests"]

      attempt = start(profile, "concurso-orgao-teste")

      assert Enum.frequencies_by(attempt["questions"], & &1["subject"]) == %{
               "Legislação de Trânsito (CTB)" => 12,
               "Raciocínio Lógico" => 8
             }

      body = %{answers: answers(attempt["questions"], "C")}

      result =
        profile
        |> conn_for()
        |> post("/api/attempts/#{attempt["id"]}/submit", body)
        |> json_response(200)

      assert result["scorePercent"] == 100.0

      assert Repo.all(from t in "user_attempt_telemetry", distinct: true, select: t.blueprint_id) ==
               ["area-policial"]

      assert profile
             |> conn_for()
             |> post("/api/exams", %{slotId: "concurso-nao-existe"})
             |> json_response(404)
    end

    test "linha do edital com várias disciplinas é dividida, sem repetir a mesma" do
      ids = fn name, area ->
        name |> OneConc.Catalog.Blueprints.match_subjects(area) |> Enum.map(& &1.id)
      end

      assert ids.("Direito Penal e Processual Penal", "direito") == [
               "dir-processual-penal",
               "dir-penal"
             ]

      assert ids.("Contabilidade Aplicada e Português", "ti") |> Enum.sort() == [
               "dir-portugues",
               "pol-contabilidade"
             ]

      assert ids.("Direito Constitucional e Administrativo", "policial") == ["pol-const-adm"]
      assert ids.("Seguridade Social", "direito") == ["con-seguridade"]
      assert ids.("Assunto desconhecido", "direito") == []
    end

    test "abastecimento gera um lote, agenda o próximo e para quando a IA recusa" do
      ai_stub(fn number, letter -> %{number: number, answer: letter, ambiguous: false} end)
      # Só faltam questões de múltipla escolha de uma disciplina.
      for area <- ~w(direito policial ti),
          board <- ~w(FGV CEBRASPE),
          do: seed_questions(area, board, 20)

      Repo.delete_all(
        from q in Question,
          where: q.subject_id == "ti-cloud" and q.question_format == "multiple_choice_5"
      )

      assert [%{subject_id: "ti-cloud", count: 0}] = StockQuestions.gaps(20)
      assert :ok = perform_job(StockQuestions, %{})
      assert [%{count: 10}] = StockQuestions.gaps(20)
      assert_enqueued(worker: StockQuestions)

      Repo.delete_all(Oban.Job)
      stub_ai(fn _ -> "isto não é JSON" end)
      assert :ok = perform_job(StockQuestions, %{})
      assert_enqueued(worker: StockQuestions)

      Repo.delete_all(Oban.Job)
      stub_ai(fn _ -> {:status, 429} end)
      assert {:cancel, _reason} = perform_job(StockQuestions, %{})
      refute_enqueued(worker: StockQuestions)
    end

    test "prova da OAB usa quatro alternativas" do
      insert_contest([%{"name" => "Ética Profissional", "weightPercent" => 100}], %{
        board: "FGV (OAB)",
        blueprint_json: %{
          "subjects" => [%{"name" => "Ética Profissional", "weightPercent" => 100}],
          "questionFormat" => "multiple_choice_4"
        }
      })

      assert {:ok, %{board: "FGV", question_format: "multiple_choice_4"}} =
               OneConc.Exams.Contests.fetch("concurso-orgao-teste")
    end
  end

  test "gabarito ausente, inválido ou alternativas repetidas são rejeitados" do
    valid = %{
      board: "FGV",
      organ: "X",
      exam_year: 2025,
      subject_tag: "S",
      topic_tag: "T",
      question_format: "multiple_choice_5",
      statement: "Enunciado com tamanho suficiente para valer.",
      origin: "ia",
      options: for(id <- ~w(A B C D E), do: %{"id" => id, "text" => "t#{id}"}),
      correct_option_ids: ["b"]
    }

    assert Question.changeset(valid).valid?
    refute Question.changeset(%{valid | correct_option_ids: []}).valid?
    refute Question.changeset(%{valid | correct_option_ids: ["F"]}).valid?

    refute Question.changeset(%{
             valid
             | options: for(id <- ~w(A B C D E), do: %{"id" => id, "text" => "igual"})
           }).valid?

    refute Question.changeset(%{valid | options: Enum.take(valid.options, 4)}).valid?
  end
end
