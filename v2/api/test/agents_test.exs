defmodule OneConc.AgentsTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.Agents
  alias OneConc.Agents.{Agent, Classroom, Manager, Rules, VirtualStudent}
  alias OneConc.AI.Spend
  alias OneConc.Content.Review
  alias OneConc.School.Lesson
  alias OneConc.Exams.{Contests, PastExams, Question, Trends}

  alias OneConc.Workers.{
    ConfirmContent,
    CreateLesson,
    ImportPastExam,
    StockLessons,
    StockQuestions
  }

  @topics ["Infrações e Penalidades", "Crimes de Trânsito"]

  defp contest_fixture(slug, attrs \\ %{}) do
    row = %{
      slug: slug,
      title: "Agente",
      organ: "Órgão #{slug}",
      board: "FGV",
      exam_year: 2026,
      status: "aberto",
      content_hash: "hash-#{slug}",
      category_track: "policial",
      blueprint_json: %{
        "subjects" => [
          %{
            "name" => "Legislação de Trânsito (CTB)",
            "weightPercent" => 100,
            "syllabusTopics" => @topics
          }
        ],
        "questionFormat" => "multiple_choice_5"
      }
    }

    Repo.insert_all("catalog_exam_editais", [Map.merge(row, attrs)])
  end

  defp agent(slug), do: Repo.get_by!(Agent, contest_slug: slug)

  defp question(attrs) do
    n = System.unique_integer([:positive])

    %{
      board: "FGV",
      organ: "Órgão",
      exam_year: 2025,
      subject_tag: "Legislação de Trânsito (CTB)",
      topic_tag: hd(@topics),
      question_format: "multiple_choice_5",
      statement: "Questão número #{n} com um enunciado completo para o teste.",
      options: for(id <- ~w(A B C D E), do: %{"id" => id, "text" => "Alternativa #{id}"}),
      correct_option_ids: ["C"],
      origin: "ia",
      review_status: "verificada_auto",
      area: "policial",
      subject_id: "pol-transito"
    }
    |> Map.merge(attrs)
    |> Question.changeset()
    |> Repo.insert!()
  end

  # Elabora questões com o tópico pedido e resolve todas corretamente.
  defp elaborate(topic) do
    counter = :counters.new(1, [])

    stub_ai(fn prompt ->
      if prompt =~ "Resolva cada questão" do
        answers =
          for block <- prompt |> String.split("QUESTÃO ") |> tl(),
              {number, _} = Integer.parse(block),
              [_, letter] = Regex.run(~r/([A-E])\) correta/, block),
              do: %{number: number, answer: letter, ambiguous: false}

        %{answers: answers}
      else
        questions =
          for _ <- 1..10 do
            :counters.add(counter, 1, 1)
            n = :counters.get(counter, 1)
            words = for w <- 1..25, do: "palavra#{n}x#{w}"

            %{
              topic: topic,
              statement: Enum.join(words, " "),
              options:
                for(
                  {id, text} <- Enum.zip(~w(A B C D E), ~w(correta b2 c3 d4 e5)),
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

  describe "alunos virtuais" do
    @subject "pol-transito"

    defp lesson(topic, level, attrs \\ %{}) do
      Repo.insert!(
        struct!(
          Lesson,
          Map.merge(
            %{
              subject_id: @subject,
              topic: topic,
              depth: "detalhada",
              level: level,
              title: "Capítulo",
              content: %{"version" => Lesson.version()}
            },
            attrs
          )
        )
      )
    end

    test "sem aluno real, escrevem os fundamentos de tudo antes do segundo nível" do
      contest_fixture("um")
      # Dois concursos com os mesmos assuntos não pedem o mesmo capítulo duas vezes.
      contest_fixture("dois")

      assert VirtualStudent.path() |> Enum.sort() ==
               Enum.sort(for t <- @topics, do: {@subject, t})

      assert :ok = perform_job(StockLessons, %{})

      assert [%{args: %{"level" => 1, "stock" => true} = first}] =
               all_enqueued(worker: CreateLesson)

      # O que já foi tentado hoje dá a vez ao próximo.
      assert %{level: 1, topic: second} = VirtualStudent.next_chapter()
      assert Enum.sort([first["topic"], second]) == Enum.sort(@topics)

      for topic <- @topics, do: lesson(topic, 1)
      assert %{level: 2} = VirtualStudent.next_chapter()
      for topic <- @topics, level <- 2..3, do: lesson(topic, level)
      assert VirtualStudent.next_chapter() == nil
      assert {:cancel, _} = perform_job(StockLessons, %{})
    end

    test "o painel mostra o que falta, sem criar contas" do
      contest_fixture("um")
      Manager.run()
      lesson(hd(@topics), 1)
      for _ <- 1..40, do: question(%{})

      %{total: total, contests: contests} = VirtualStudent.coverage()
      assert contests == %{"concurso-um" => total}

      assert %{topics: 2, chapters: 1, chapters_goal: 6, questions: 40, questions_goal: 60} =
               total

      # Um terço do capítulo e as questões completas de um assunto: (1/3 + 1) de 6 partes. As dez
      # questões a mais não escondem a falta no outro assunto.
      assert total.percent == 22
      assert Repo.aggregate(OneConc.Students.Profile, :count) == 0
    end
  end

  describe "limite de gasto em dólares" do
    setup do
      put = &Application.put_env(:one_conc, &1, &2)
      old = Application.fetch_env!(:one_conc, :ai_prices)

      on_exit(fn ->
        put.(:ai_prices, old)
        Application.delete_env(:one_conc, :ai_daily_budget_usd)
      end)

      put.(:ai_prices, %{"barato" => {0.1, 1.0}, "caro" => {1.0, 10.0}})
      put.(:ai_daily_budget_usd, 4.0)
    end

    defp spend(purpose, model, output),
      do: Spend.record(model, [purpose: purpose], %{"candidatesTokenCount" => output}, true)

    test "para o trabalho automático quando o valor do dia acaba" do
      contest_fixture("um")
      spend("aulas_estoque", "barato", 1_000_000)
      assert_in_delta Spend.today_usd(), 1.0, 0.001
      assert Spend.background_room?()

      # Modelo sem preço conta como o mais caro.
      spend("aulas_estoque", "desconhecido", 300_000)
      assert_in_delta Spend.today_usd(), 4.0, 0.001
      refute Spend.background_room?()
      assert {:cancel, _} = perform_job(StockLessons, %{})
      assert all_enqueued(worker: CreateLesson) == []
    end

    test "o motor de confirmação usa no máximo um quarto" do
      spend("confirmacao", "barato", 900_000)
      assert Spend.within_budget?("confirmacao", 0.25)
      spend("confirmacao", "barato", 200_000)
      refute Spend.within_budget?("confirmacao", 0.25)
      assert Spend.background_room?()
      assert {:cancel, _} = perform_job(ConfirmContent, %{})
    end
  end

  describe "gerente" do
    test "cada concurso ganha um agente exclusivo, com as regras do edital e da banca" do
      contest_fixture("um")
      contest_fixture("dois", %{board: "Vunesp"})
      Manager.run()
      Manager.run()

      assert Repo.aggregate(Agent, :count) == 2
      assert %{board: "FGV", status: "ativo", rules_version: 1, rules: rules} = agent("um")
      assert [%{"id" => "pol-transito", "topics" => @topics}] = rules["subjects"]
      assert rules["style"] != agent("dois").rules["style"]
    end

    test "publicar um edital na revisão contrata o agente na hora" do
      review =
        Repo.insert!(%Review{
          kind: "edital",
          external_id: "novo-concurso",
          title: "Detran — Agente",
          payload: %{}
        })

      payload = %{
        organ: "Detran",
        board: "FCC",
        status: "aberto",
        track: "policial",
        examYear: 2027,
        subjects: ["Legislação de Trânsito", "Língua Portuguesa"]
      }

      assert user_fixture()
             |> admin_conn()
             |> post("/api/admin/reviews/#{review.id}/approve", %{payload: payload})
             |> json_response(200)

      # Sem pesos no edital, as disciplinas valem o mesmo.
      assert %{board: "FCC", rules: %{"subjects" => subjects}} = agent("novo-concurso")
      assert Enum.map(subjects, & &1["weight"]) |> Enum.uniq() |> length() == 1
      assert length(subjects) == 2
    end

    test "edital alterado gera nova versão das regras; concurso encerrado aposenta o agente" do
      contest_fixture("um")
      Manager.run()

      set = fn changes ->
        Repo.update_all(from(e in "catalog_exam_editais", where: e.slug == "um"), set: changes)
        Manager.run()
      end

      set.(board: "FCC")
      assert %{rules_version: 2, board: "FCC"} = agent("um")
      set.(status: "historico")
      assert %{status: "aposentado", daily_requests: 0} = agent("um")
      set.(status: "aberto")
      assert %{status: "ativo"} = agent("um")
    end

    test "linha com duas disciplinas: cada tópico vai para a disciplina certa" do
      contest_fixture("um", %{
        blueprint_json: %{
          "subjects" => [
            %{
              "name" => "Raciocínio Lógico e Contabilidade Geral",
              "weightPercent" => 100,
              "syllabusTopics" => [
                "Lógica Proposicional e Conjuntos",
                "Patrimônio, Escrituração e Demonstrações Contábeis"
              ]
            }
          ]
        }
      })

      Manager.run()
      topics = Map.new(agent("um").rules["subjects"], &{&1["id"], &1["topics"]})
      assert topics["pol-rlm"] == ["Lógica Proposicional e Conjuntos"]
      assert topics["pol-contabilidade"] == ["Patrimônio, Escrituração e Demonstrações Contábeis"]
    end

    test "a verba soma o teto e favorece o concurso que os alunos escolheram" do
      contest_fixture("um")
      contest_fixture("dois")
      user_fixture(%{target_contest: "concurso-dois"})
      Manager.run()
      budget = Application.fetch_env!(:one_conc, :agents).daily_requests
      assert agent("um").daily_requests + agent("dois").daily_requests == budget
      assert agent("dois").daily_requests > agent("um").daily_requests
      # O trabalho também começa por ele.
      assert {%{contest_slug: "dois"}, _gap} = Manager.next_task()
    end

    test "agente que estoura a verba para de trabalhar" do
      contest_fixture("um")
      Manager.run()
      agent = agent("um")
      assert {%{id: id}, %{subject_id: "pol-transito"}} = Manager.next_task()
      assert id == agent.id

      for _ <- 1..agent.daily_requests,
          do: Spend.record("modelo", [agent_id: agent.id, purpose: "questoes"], %{}, true)

      assert Manager.next_task() == nil
    end

    test "qualidade baixa pausa por um dia; muita rejeição humana só o administrador libera" do
      contest_fixture("um")
      contest_fixture("dois")
      Manager.run()
      for _ <- 1..3, do: Manager.record_run(agent("um").id, "pol-transito", 10, 1)

      for n <- 1..10 do
        question(%{
          agent_id: agent("dois").id,
          review_status: if(n <= 5, do: "rejeitada", else: "aprovada")
        })
        |> Ecto.Changeset.change(reviewed_at: DateTime.utc_now())
        |> Repo.update!()
      end

      Manager.run()
      assert %{status: "pausado", paused_until: %DateTime{}, daily_requests: 0} = agent("um")
      assert %{status: "pausado", paused_until: nil} = agent("dois")

      agent("um")
      |> Ecto.Changeset.change(paused_until: DateTime.add(DateTime.utc_now(), -1))
      |> Repo.update!()

      Manager.run()
      # A avaliação recomeça do zero depois da pausa.
      Manager.run()
      assert %{status: "ativo"} = agent("um")
      assert %{status: "pausado"} = agent("dois")

      admin = user_fixture()
      path = "/api/admin/agents/#{agent("dois").id}/status"
      assert admin |> conn_for() |> post(path, %{action: "reativar"}) |> json_response(403)

      assert %{"status" => "ativo"} =
               admin |> admin_conn() |> post(path, %{action: "reativar"}) |> json_response(200)
    end
  end

  describe "agente" do
    test "elabora só para o próprio concurso, e o gasto fica no nome dele" do
      contest_fixture("um")
      Manager.run()
      elaborate(hd(@topics))
      # Sem lacunas no banco geral, o lote é sempre do agente.
      for area <- ~w(direito policial ti),
          board <- ~w(FGV CEBRASPE),
          do: seed_questions(area, board, 20)

      assert :ok = perform_job(StockQuestions, %{})
      agent = agent("um")
      own = Repo.all(from q in Question, where: q.agent_id == ^agent.id)
      assert length(own) == 10
      assert Enum.all?(own, &(&1.board == "FGV" and &1.topic_tag in @topics))
      assert Spend.requests_today()[agent.id] >= 2
    end

    test "tópico fora do edital é descartado, mesmo que a questão esteja certa" do
      contest_fixture("um")
      agent = Agents.for_slot("concurso-um")
      elaborate("Assunto que não está no edital")

      target = %{
        subject_id: "pol-transito",
        topic: hd(@topics),
        count: 5,
        difficulty_b: 0.0,
        directive: "explore_initial_baseline"
      }

      context = %{board: "FGV", question_format: "multiple_choice_5", agent: agent}
      assert {:ok, []} = OneConc.AI.QuestionGenerator.generate(target, context)
      assert Repo.aggregate(Question, :count) == 0
    end

    test "regras: formato, tamanho, alternativa genérica e cópia" do
      contest_fixture("um")
      rules = Agents.for_slot("concurso-um").rules
      words = Enum.map_join(1..30, " ", &"palavra#{&1}")

      good = %Question{
        question_format: "multiple_choice_5",
        subject_id: "pol-transito",
        topic_tag: hd(@topics),
        statement: words,
        options: [%{"id" => "A", "text" => "Multa"}]
      }

      assert Rules.violations(good, rules) == []
      assert ["formato" <> _] = Rules.violations(%{good | question_format: "x"}, rules)
      assert ["enunciado" <> _] = Rules.violations(%{good | statement: "Curto."}, rules)
      assert ["quase igual" <> _] = Rules.violations(good, rules, [words <> " final"])

      generic = %{good | options: [%{"id" => "E", "text" => "Nenhuma das anteriores"}]}
      assert ["alternativa" <> _] = Rules.violations(generic, rules)
    end

    test "a prova de um concurso nunca usa questão do agente de outro" do
      contest_fixture("um")
      contest_fixture("dois")
      Manager.run()
      for _ <- 1..20, do: question(%{agent_id: agent("um").id})
      for _ <- 1..20, do: question(%{agent_id: agent("dois").id})

      open = fn slot ->
        user_fixture()
        |> conn_for()
        |> post("/api/exams", %{slotId: slot})
        |> json_response(201)
      end

      %{"id" => id, "status" => "pronta"} = open.("concurso-dois")

      owners =
        Repo.all(
          from a in OneConc.Exams.Answer,
            join: q in Question,
            on: q.id == a.question_id,
            where: a.attempt_id == ^id,
            select: q.agent_id
        )

      assert length(owners) == 20
      assert Enum.uniq(owners) == [agent("dois").id]
      # As provas gerais da área também não usam questões exclusivas.
      assert %{"status" => "preparando"} = open.("diagnostico-direito")
    end
  end

  test "o painel do Cérebro mostra agentes, gasto e alunos, só para administradores" do
    contest_fixture("um")

    contest_fixture("sem-disciplina", %{
      blueprint_json: %{"subjects" => [%{"name" => "Assunto desconhecido"}]}
    })

    Manager.run()

    Spend.record(
      "m",
      [purpose: "leis"],
      %{"promptTokenCount" => 100, "candidatesTokenCount" => 5},
      true
    )

    profile = user_fixture()
    assert profile |> conn_for() |> get("/api/admin/agents") |> json_response(403)
    body = profile |> admin_conn() |> get("/api/admin/agents") |> json_response(200)
    assert [%{"board" => "FGV", "gaps" => 1, "requestsToday" => 0}] = body["agents"]
    assert [%{"slug" => "sem-disciplina"}] = body["unassigned"]

    assert [%{"key" => "leis", "inputTokens" => 100, "outputTokens" => 5, "costUsd" => nil}] =
             body["spending"]["today"]

    assert [%{"exams" => 0}] = body["students"]
  end

  test "painel ao vivo: motores, banco e buscas externas, só para o administrador" do
    profile = user_fixture()
    assert profile |> conn_for() |> get("/api/admin/live") |> json_response(403)

    Req.Test.stub(OneConc.HTTP, &Plug.Conn.send_resp(&1, 200, "lei"))
    Req.get!(OneConc.HTTP.new(url: "https://www.planalto.gov.br/lei"))

    # A IA tem registro próprio; aqui importa o motivo da recusa.
    stub_ai(fn _prompt -> {:status, 429} end)
    assert {:error, _} = OneConc.AI.text([%{text: "oi"}])

    Oban.insert!(OneConc.Workers.CreateLesson.new(%{topic: "Crase", user_id: "secreto"}))
    Repo.update_all(Oban.Job, set: [state: "executing", attempted_at: DateTime.utc_now()])

    conn = profile |> admin_conn() |> get("/api/admin/live")
    body = json_response(conn, 200)

    assert [%{"host" => "www.planalto.gov.br", "calls" => 1, "bytes" => 3, "failures" => 0}] =
             body["outside"]["sites"]

    assert body["outside"]["ai"]["failures"] > 0
    assert body["spending"]["lastRefusal"]["reason"] == "limite"
    assert [%{"engine" => "Escritor de capítulos", "about" => "Crase"}] = body["running"]
    assert %{"running" => 1} = Enum.find(body["engines"], &(&1["id"] == "CreateLesson"))
    assert body["database"]["bytes"] > 0
    refute conn.resp_body =~ "secreto"
  end

  describe "sala de alunos simulados" do
    setup do
      on_exit(fn -> Classroom.open(0) end)
      contest_fixture("sala")
      :ok
    end

    test "só o administrador abre, e a sala aparece no painel sem criar alunos" do
      profile = user_fixture()
      path = "/api/admin/classroom"
      assert profile |> conn_for() |> post(path, %{count: 2}) |> json_response(403)

      for bad <- [11, -1, "3", nil],
          do: assert(profile |> admin_conn() |> post(path, %{count: bad}) |> json_response(422))

      users = Repo.aggregate("student_study_profiles", :count)
      assert profile |> admin_conn() |> post(path, %{count: 10}) |> json_response(200)
      for _ <- 1..30, do: send(Classroom, :tick)

      body = profile |> admin_conn() |> get("/api/admin/live") |> json_response(200)
      assert length(body["classroom"]["students"]) == 10
      assert Enum.any?(body["classroom"]["students"], &(&1["topic"] in @topics))
      refute Map.has_key?(hd(body["classroom"]["students"]), "steps")
      assert Repo.aggregate("student_study_profiles", :count) == users
      assert Repo.aggregate("exam_answers", :count) == 0

      assert profile |> admin_conn() |> post(path, %{count: 0}) |> json_response(200)
      assert Classroom.snapshot().students == []
    end

    test "estuda o que há no banco, com reforço quando erra" do
      for _ <- 1..7, do: question(%{})
      question(%{review_status: "rejeitada"})
      [student] = Classroom.enroll(1)
      topic = student.topics |> hd() |> elem(2)

      # Sem capítulo, vai às questões: no máximo cinco, só do assunto.
      student = Classroom.step(student, 0.0)
      assert student.missing == 1 and student.topic == topic
      student = if topic == hd(@topics), do: student, else: Classroom.step(student, 0.0)
      assert length(student.steps) == 5

      student = Classroom.step(student, 0.0)
      assert %{right: 1, wrong: 0, questions: 1, last: :right} = student
      assert %{right: 1, wrong: 1, questions: 2} = Classroom.step(student, 0.99)

      reading = %{student | steps: [{:answer, :page, "p", [{:read, "reforço"}]}, :chapter_done]}
      assert %{steps: [{:read, "reforço"}, :chapter_done]} = Classroom.step(reading, 0.99)
      assert %{steps: [:chapter_done]} = ok = Classroom.step(reading, 0.0)
      assert %{chapters: 1} = Classroom.step(ok, 0.0)
    end
  end

  describe "tendências" do
    test "o que mais caiu na banca e no órgão pesa mais, sem zerar o resto" do
      contest_fixture("um")
      {:ok, contest} = Contests.fetch("concurso-um")
      [first, second] = @topics
      assert %{confidence: "baixa", topics: topics} = Trends.forecast(contest)
      assert topics |> Enum.map(& &1.share) |> Enum.uniq() == [50.0]

      real = %{origin: "prova_real", review_status: "aprovada", exam_year: 2026}
      for _ <- 1..4, do: question(Map.merge(real, %{topic_tag: second, organ: "Órgão um"}))
      question(Map.merge(real, %{topic_tag: first, board: "FCC"}))
      # Questão ainda não aprovada não conta.
      question(%{real | review_status: "pendente"})

      assert %{sample: %{total: 5, board: 4, organ: 4}, topics: [top, low]} =
               Trends.forecast(contest)

      assert top.topic == second and top.seen == 4 and top.share > 80
      assert low.share > 0
    end

    test "tópico escrito de outro jeito é reconhecido; assunto estranho não" do
      match = &Trends.match_topic(%{topic_tag: &1, statement: "Texto."}, @topics)
      assert match.("Penalidades e infrações no CTB") == hd(@topics)
      assert match.("Crase") == nil
    end
  end

  describe "provas antigas" do
    @pdf Base.encode64("%PDF-1.4 conteúdo de teste")

    defp upload(profile, attrs \\ %{}) do
      body =
        Map.merge(
          %{
            board: "FGV",
            organ: "Órgão um",
            role: "Agente",
            examYear: 2022,
            examPdf: @pdf,
            keyPdf: @pdf,
            rightsConfirmed: true
          },
          attrs
        )

      profile |> admin_conn() |> post("/api/admin/past-exams", body)
    end

    defp read_exam(verifier_answer) do
      reads = :counters.new(1, [])

      stub_ai(fn prompt ->
        if prompt =~ "gabarito oficial" do
          :counters.add(reads, 1, 1)
          fifth = if :counters.get(reads, 1) == 1, do: "B", else: verifier_answer

          %{
            questionFormat: "multiple_choice_5",
            answers:
              for n <- 1..6 do
                %{number: n, answer: if(n == 5, do: fifth, else: "C"), annulled: n == 6}
              end
          }
        else
          %{
            questions:
              for n <- 1..6 do
                %{
                  number: n,
                  statement: "Enunciado real número #{n}, copiado da prova antiga.",
                  options: for(id <- ~w(A B C D E), do: %{id: id, text: "Opção #{id}"}),
                  needsImage: n == 4,
                  subjectId: if(n == 3, do: "nenhuma", else: "pol-transito"),
                  topic: hd(@topics)
                }
              end
          }
        end
      end)
    end

    defp run_import(id),
      do: for(_ <- 1..3, do: assert(:ok = perform_job(ImportPastExam, %{past_exam_id: id})))

    test "lê, descarta o que não é seguro, espera aprovação e só então entra em uso" do
      read_exam("D")
      admin = user_fixture()
      %{"id" => id} = admin |> upload() |> json_response(201)
      assert_enqueued(worker: ImportPastExam, args: %{past_exam_id: id})
      run_import(id)

      get_exam = fn ->
        [exam] =
          (admin |> admin_conn() |> get("/api/admin/past-exams") |> json_response(200))["items"]

        exam
      end

      assert %{"status" => "revisao", "pending" => 3, "unclassified" => 1, "report" => report} =
               get_exam.()

      # 5: as duas leituras do gabarito divergem. 6: anulada. 4: depende de imagem.
      assert %{"salvas" => 3, "semGabarito" => 1, "anuladas" => 1, "comImagem" => 1} = report

      assert %{rows: [[nil, nil]]} = Repo.query!("select exam_pdf, key_pdf from past_exams")
      assert Enum.all?(Repo.all(Question), &(&1.review_status == "pendente"))

      assert %{"approved" => 2} =
               admin
               |> admin_conn()
               |> post("/api/admin/past-exams/#{id}/publish")
               |> json_response(200)

      assert %{"status" => "publicada", "approved" => 2, "pending" => 1} = get_exam.()
      assert admin |> upload() |> json_response(409)
    end

    test "IA fora do ar: tenta de novo, avisa a falha e pode continuar depois" do
      stub_ai(fn _ -> {:status, 503} end)
      admin = user_fixture()
      %{"id" => id} = admin |> upload() |> json_response(201)
      args = %{past_exam_id: id}
      assert {:error, _} = perform_job(ImportPastExam, args)
      assert {:cancel, _} = perform_job(ImportPastExam, args, attempt: 5, max_attempts: 5)
      assert %{status: "falhou"} = Repo.get!(PastExams.PastExam, id)

      assert admin
             |> admin_conn()
             |> post("/api/admin/past-exams/#{id}/retry")
             |> json_response(200)

      read_exam("B")
      run_import(id)
      assert %{status: "revisao"} = Repo.get!(PastExams.PastExam, id)
    end

    test "exige direito de uso, PDF de verdade e link oficial" do
      admin = user_fixture()
      assert admin |> upload(%{rightsConfirmed: false}) |> json_response(422)
      assert admin |> upload(%{examPdf: Base.encode64("não é pdf")}) |> json_response(422)
      assert admin |> upload(%{board: "Banca X"}) |> json_response(422)

      assert admin
             |> upload(%{examPdf: "", examUrl: "https://exemplo.com/prova.pdf"})
             |> json_response(422)

      assert admin
             |> conn_for()
             |> post("/api/admin/past-exams", %{})
             |> json_response(403)

      assert PastExams.official?("https://cdn.cebraspe.org.br/prova.pdf")
      assert PastExams.official?("https://www.gov.br/pf/prova.pdf")
      refute PastExams.official?("http://www.gov.br/pf/prova.pdf")
      refute PastExams.official?("https://falsocebraspe.org.br/prova.pdf")
      refute PastExams.official?("https://gov.br.exemplo.com/prova.pdf")
      refute PastExams.official?("https://a@www.gov.br/prova.pdf")
    end
  end
end
