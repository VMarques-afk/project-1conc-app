defmodule OneConc.StudyTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.Students
  alias OneConc.Study.{Cards, Plan, Program}
  alias OneConc.Workers.StockCards

  defp get_study(profile), do: profile |> conn_for() |> get("/api/study") |> json_response(200)

  defp contest_fixture do
    Repo.insert_all("catalog_exam_editais", [
      %{
        slug: "inss-teste",
        title: "INSS — Técnico",
        organ: "INSS",
        board: "Cebraspe",
        exam_year: 2026,
        status: "aberto",
        content_hash: "h",
        category_track: "administrativo_previdenciario",
        blueprint_json: %{
          "subjects" => [
            %{"name" => "Seguridade Social", "weightPercent" => 70},
            %{"name" => "Língua Portuguesa", "weightPercent" => 30}
          ],
          "questionFormat" => "true_false_penalty"
        }
      }
    ])
  end

  defp choose(profile, attrs),
    do: profile |> conn_for() |> put("/api/me/profile", attrs)

  defp card_fixture(attrs \\ %{}) do
    {:ok, card} =
      %{
        subject_id: "con-seguridade",
        topic: "Benefícios",
        kind: "conceito",
        front: "O que é carência?",
        back: "Número mínimo de contribuições para ter direito ao benefício.",
        origin: "ia"
      }
      |> Map.merge(attrs)
      |> Cards.insert()

    card
  end

  test "o plano só tem o que o edital escolhido pede, e a data define o ritmo" do
    contest_fixture()
    profile = user_fixture(%{area: "policial"})
    date = Date.add(Students.today(), 10)

    assert %{"area" => "direito", "board" => "CEBRASPE", "targetConcurso" => "INSS — Técnico"} =
             profile
             |> choose(%{targetContest: "concurso-inss-teste", examDate: date, dailyMinutes: 90})
             |> json_response(200)

    study = get_study(profile)
    assert %{"daysLeft" => 10, "dailyMinutes" => 90, "phase" => %{"id" => "reta_final"}} = study
    assert study["contest"]["organ"] == "INSS"
    assert Enum.map(study["subjects"], & &1["id"]) == ["con-seguridade", "dir-portugues"]
    assert study["nextExam"]["slotId"] == "concurso-inss-teste"

    assert length(study["week"]) == 7
    used = for day <- study["week"], block <- day["blocks"], uniq: true, do: block["subjectId"]
    assert Enum.sort(used) == ["con-seguridade", "dir-portugues"]

    for day <- study["week"] do
      assert day["blocks"] |> Enum.map(& &1["minutes"]) |> Enum.sum() == 90

      for %{"steps" => s, "minutes" => minutes} <- day["blocks"],
          do: assert(s["theory"] + s["questions"] + s["review"] == minutes)
    end
  end

  test "mudar a área à mão desfaz o vínculo com o concurso; limpar a data também funciona" do
    contest_fixture()
    profile = user_fixture()
    date = Date.add(Students.today(), 100)
    choose(profile, %{targetContest: "concurso-inss-teste", examDate: date})
    choose(profile, %{area: "ti", examDate: ""})

    assert %{"contest" => nil, "examDate" => nil, "daysLeft" => nil} = get_study(profile)

    assert profile |> choose(%{targetContest: "concurso-falso"}) |> json_response(422)

    assert profile
           |> choose(%{examDate: Date.add(Students.today(), -1)})
           |> json_response(422)

    assert profile |> choose(%{dailyMinutes: 5}) |> json_response(422)
  end

  test "quanto mais perto da prova, mais questões e menos teoria" do
    phases = Enum.map([5, 40, 100, 300], &Plan.phase/1)
    assert Enum.map(phases, & &1.id) == ~w(reta_final intensivo ritmo_constante base_detalhada)
    theory = Enum.map(phases, & &1.mix.theory)
    assert theory == Enum.sort(theory)
    assert Enum.all?(phases, &(Enum.sum(Map.values(&1.mix)) == 100))
    assert Plan.phase(nil).id == "ritmo_constante"
  end

  test "reta final corta disciplinas de baixo retorno; prazo longo cobre todas" do
    subjects =
      for {id, weight} <- [a: 50, b: 30, c: 12, d: 8],
          do: %{
            id: id,
            name: "#{id}",
            weight_percent: weight,
            mastery: nil,
            syllabus_topics: ["t1", "t2"]
          }

    ids = fn days ->
      for day <- Plan.week(subjects, Plan.phase(days), 60, ~D[2026-12-21]),
          block <- day.blocks,
          uniq: true,
          do: block.subject_id
    end

    assert Enum.sort(ids.(5)) == [:a, :b]
    assert Enum.sort(ids.(300)) == [:a, :b, :c, :d]
    # Quem já domina a matéria recebe menos tempo dela.
    assert Plan.score(%{weight_percent: 50, mastery: 0.9}) <
             Plan.score(%{weight_percent: 50, mastery: 0.1})
  end

  test "o que o aluno erra nos cards muda a prioridade e volta primeiro no plano" do
    subject = %{
      id: "a",
      name: "A",
      weight_percent: 50,
      mastery: 0.6,
      syllabus_topics: ~w(t1 t2 t3),
      weak_topics: [],
      cards: %{reviewed: 0, strength: nil}
    }

    forgets = %{subject | cards: %{reviewed: 10, strength: 0.0}}
    knows = %{subject | cards: %{reviewed: 10, strength: 1.0}}
    assert Plan.score(forgets) > Plan.score(subject)
    assert Plan.score(knows) < Plan.score(subject)
    # Um card só quase não pesa.
    assert_in_delta Plan.score(%{subject | cards: %{reviewed: 1, strength: 0.0}}),
                    Plan.score(subject),
                    1

    week = Plan.week([%{subject | weak_topics: ["t3"]}], Plan.phase(100), 60, ~D[2026-12-21])
    blocks = Enum.flat_map(week, & &1.blocks)
    assert Enum.any?(blocks, & &1.weak)
    assert Enum.any?(blocks, &(not &1.weak))
    for block <- blocks, do: assert(block.weak == (block.topic == "t3"))
  end

  test "card errado aparece no plano da semana" do
    profile = user_fixture(%{area: "policial"})
    topic = "Prisões (Flagrante, Preventiva e Temporária)"
    card = card_fixture(%{subject_id: "pol-penal", topic: topic})
    {:ok, _} = OneConc.Study.rate_card(profile, card.id, "errei")
    study = get_study(profile)
    weak = for day <- study["week"], block <- day["blocks"], block["weak"], do: block["topic"]
    assert weak != [] and Enum.uniq(weak) == [topic]
    subject = Enum.find(study["subjects"], &(&1["id"] == "pol-penal"))
    assert %{"reviewed" => 1, "strength" => +0.0} = subject["cards"]
  end

  describe "plano até a prova" do
    defp get_plan(profile, query \\ ""),
      do: profile |> conn_for() |> get("/api/study/plan" <> query)

    defp minutes(plan),
      do: for(m <- plan["months"], d <- m["days"], b <- d["blocks"], do: b["minutes"])

    test "vai de hoje à véspera da prova, sem dia nem tópico em branco" do
      contest_fixture()
      profile = user_fixture(%{area: "policial"})
      date = Date.add(Students.today(), 300)
      choose(profile, %{targetContest: "concurso-inss-teste", examDate: date, dailyMinutes: 60})
      plan = profile |> get_plan() |> json_response(200)

      days = Enum.flat_map(plan["months"], & &1["days"])

      assert Enum.map(days, & &1["date"]) ==
               Enum.map(Date.range(Students.today(), Date.add(date, -1)), &to_string/1)

      assert Enum.all?(days, &(&1["blocks"] != []))
      assert Enum.sum(minutes(plan)) == 300 * 60
      assert Enum.all?(plan["topics"], &(&1["plannedMinutes"] > 0))

      # A soma por disciplina e por tópico bate com o calendário.
      for list <- ["topics", "subjects"],
          do: assert(plan[list] |> Enum.map(& &1["plannedMinutes"]) |> Enum.sum() == 18_000)

      assert Enum.map(plan["subjects"], & &1["points"]) == [70.0, 30.0]
      assert for(s <- plan["subjects"], do: s["minHours"] < s["maxHours"]) == [true, true]
      # O peso cresce conforme a prova chega.
      intensity = Enum.map(plan["months"], & &1["intensity"])
      assert intensity == Enum.sort(intensity)
      assert {List.first(intensity), List.last(intensity)} == {1, 4}
      refute plan["assumedDate"]
    end

    test "a semana atual é a mesma da página de Estudos, com ou sem tempo de sobra" do
      contest_fixture()
      profile = user_fixture()

      for {days, minutes} <- [{300, 60}, {40, 15}, {5, 60}] do
        date = Date.add(Students.today(), days)

        choose(profile, %{
          targetContest: "concurso-inss-teste",
          examDate: date,
          dailyMinutes: minutes
        })

        profile = Repo.reload!(profile)
        plan = profile |> get_plan() |> json_response(200)
        study = get_study(profile)
        today = to_string(Students.today())

        planned =
          for m <- plan["months"], d <- m["days"], d["date"] == today, b <- d["blocks"] do
            topic = Enum.at(plan["topics"], b["topic"])
            {topic["subjectId"], topic["topic"], b["minutes"]}
          end

        shown =
          for d <- study["week"],
              d["date"] == today,
              b <- d["blocks"],
              do: {b["subjectId"], b["topic"], b["minutes"]}

        assert planned == shown
      end
    end

    test "sem data usa 12 meses; olhar outro concurso não muda a escolha" do
      contest_fixture()
      profile = user_fixture()
      assert %{"assumedDate" => true, "days" => 365} = profile |> get_plan() |> json_response(200)

      assert %{"contest" => %{"organ" => "INSS"}, "mine" => false} =
               profile |> get_plan("?contest=concurso-inss-teste") |> json_response(200)

      assert Repo.reload!(profile).target_contest == nil
      assert profile |> get_plan("?contest=concurso-falso") |> json_response(404)
    end

    test "prova hoje não quebra o plano" do
      profile = user_fixture(%{exam_date: Students.today()})

      assert %{"days" => 0, "months" => [], "load" => %{"min" => %{"minutesPerDay" => nil}}} =
               profile |> get_plan() |> json_response(200)
    end

    test "o tempo do aluno fica entre o mínimo e o máximo, e o que já estudou conta" do
      budget =
        Program.budget([
          %{id: "a", name: "A", weight_percent: 60, syllabus_topics: ~w(t1 t2)},
          %{id: "b", name: "B", weight_percent: 40, syllabus_topics: ~w(t3 t4)}
        ])

      # 24 h no mínimo e 80 h no máximo.
      load = fn done, days -> Program.load(budget, done, days, 60) end
      assert %{id: "apertado", min: %{hours: 24.0, minutes_per_day: 144}} = load.(%{}, 10)
      assert %{id: "equilibrado", max: %{hours: 80.0}} = load.(%{}, 30)
      assert load.(%{}, 80).id == "folgado"
      # Sobra de uma matéria não paga a falta da outra.
      assert load.(%{"a" => 14.4}, 10).id == "equilibrado"
      assert load.(%{"a" => 500.0}, 9).id == "apertado"
    end

    test "o tempo de cada matéria acompanha os pontos, e nenhuma some" do
      weights = [a: 30, b: 20, c: 20, d: 15, e: 7.5, f: 7.5]

      subjects =
        for {id, weight} <- weights,
            do: %{
              id: id,
              name: "#{id}",
              weight_percent: weight,
              mastery: nil,
              syllabus_topics: ["t1", "t2"],
              weak_topics: []
            }

      minutes = fn subjects ->
        for day <- Program.calendar(subjects, ~D[2027-01-04], ~D[2027-11-01], 60, false),
            block <- day.blocks,
            reduce: %{},
            do: (acc -> Map.update(acc, block.subject_id, block.minutes, &(&1 + block.minutes)))
      end

      total = minutes.(subjects)
      sum = total |> Map.values() |> Enum.sum()
      for {id, weight} <- weights, do: assert_in_delta(total[id] / sum * 100, weight, 5)

      # Mesmo com peso mínimo, a matéria aparece.
      light = [%{hd(subjects) | id: :z, weight_percent: 0.1} | subjects]
      assert minutes.(light)[:z] > 0
    end

    test "sem tempo para o mínimo, o plano corta o que rende menos em qualquer fase" do
      subjects =
        for {id, weight} <- [a: 50, b: 30, c: 12, d: 8],
            do: %{
              id: id,
              name: "#{id}",
              weight_percent: weight,
              mastery: nil,
              syllabus_topics: ["t1", "t2"],
              weak_topics: []
            }

      ids = fn tight? ->
        for day <-
              Program.calendar(subjects, ~D[2026-12-31], ~D[2027-02-10], 30, tight?),
            block <- day.blocks,
            uniq: true,
            do: block.subject_id
      end

      assert Enum.sort(ids.(true)) == [:a, :b]
      assert Enum.sort(ids.(false)) == [:a, :b, :c, :d]
    end
  end

  test "tempo de estudo soma, tem limite por envio e só aceita disciplina do plano" do
    profile = user_fixture()

    send_time = fn subject, seconds ->
      profile
      |> conn_for()
      |> post("/api/study/time", %{subjectId: subject, seconds: seconds})
    end

    for seconds <- [60, 99_999],
        do: assert(send_time.("dir-penal", seconds) |> json_response(200))

    assert send_time.("ti-cloud", 60) |> json_response(404)
    assert send_time.("dir-penal", -5) |> json_response(404)

    study = get_study(profile)
    assert study["time"]["today"] == [%{"subjectId" => "dir-penal", "seconds" => 360}]
    assert length(study["time"]["days"]) == 14
    assert List.last(study["time"]["days"])["seconds"] == 360
    assert user_fixture() |> get_study() |> get_in(["time", "today"]) == []
  end

  test "cards: acertar afasta a revisão, errar traz de volta, e a prova perto encurta" do
    contest_fixture()
    card = card_fixture()
    card_fixture(%{subject_id: "ti-cloud", front: "O que é nuvem pública?"})
    profile = user_fixture()
    choose(profile, %{targetContest: "concurso-inss-teste"})

    deck = fn ->
      (profile |> conn_for() |> get("/api/study/cards") |> json_response(200))["items"]
    end

    rate = fn rating ->
      profile |> conn_for() |> put("/api/study/cards/#{card.id}", %{rating: rating})
    end

    # Só cards do edital escolhido.
    assert [%{"front" => "O que é carência?", "box" => 0}] = deck.()

    days = fn body ->
      {:ok, due, _} = DateTime.from_iso8601(body["dueAt"])
      round(DateTime.diff(due, DateTime.utc_now()) / 86_400)
    end

    assert %{"box" => 2} = body = rate.("sabia") |> json_response(200)
    assert days.(body) == 3
    assert deck.() == []
    assert %{"box" => 3} = body = rate.("sabia") |> json_response(200)
    assert days.(body) == 7

    choose(profile, %{examDate: Date.add(Students.today(), 8)})
    assert %{"box" => 4} = body = rate.("sabia") |> json_response(200)
    assert days.(body) == 2

    [subject | _] = get_study(profile)["subjects"]
    assert %{"total" => 1, "due" => 0, "learned" => 1, "strength" => 0.85} = subject["cards"]

    assert %{"box" => 1} = rate.("errei") |> json_response(200)
    assert rate.("talvez") |> json_response(404)
  end

  test "erros das provas aparecem para corrigir, com a resposta certa" do
    seed_questions("direito", "FGV", 6)
    profile = user_fixture()

    %{"id" => id} =
      profile
      |> conn_for()
      |> post("/api/exams", %{slotId: "diagnostico-direito"})
      |> json_response(201)

    started = profile |> conn_for() |> post("/api/attempts/#{id}/start") |> json_response(200)

    answers =
      for q <- started["questions"],
          do: %{questionId: q["id"], selectedOption: "A", timeSpentMs: 30_000, optionSwitches: 0}

    profile
    |> conn_for()
    |> post("/api/attempts/#{id}/submit", %{answers: answers})
    |> json_response(200)

    study = get_study(profile)
    assert [%{"correctAnswer" => "C: Alternativa C"} | _] = study["corrections"]
    assert [%{"scorePercent" => +0.0}] = study["history"]
    # Acabou de fazer uma prova: a próxima segue o intervalo da fase.
    assert study["nextExam"]["days"] == study["phase"]["examEveryDays"]
  end

  test "acervo vira card, e some quando o trecho deixa de valer" do
    Repo.query!(
      "insert into knowledge_chunks (subject_tag, topic_tag, source_reference, content_excerpt) values ('Seguridade Social (INSS)', 'Benefícios', 'Lei 8.213', 'Texto do trecho oficial.')"
    )

    assert Cards.sync_library() == 1
    assert Cards.sync_library() == 0
    id = user_fixture().user_id

    assert [%{origin: "acervo", back: "Texto do trecho oficial."}] =
             Cards.deck(id, ["con-seguridade"])

    Repo.query!("update knowledge_chunks set is_active = false")
    assert Cards.deck(id, ["con-seguridade"]) == []
  end

  test "IA cria cards, a conferência descarta os errados e a fila segue" do
    user_fixture()

    stub_ai(fn prompt ->
      if prompt =~ "Confira cada card",
        do: %{cards: [%{number: 1, correct: true}, %{number: 2, correct: false}]},
        else: %{
          cards:
            for(
              n <- 1..2,
              do: %{kind: "regra", front: "Pergunta #{n} do card", back: "Resposta #{n} do card"}
            )
        }
    end)

    assert :ok = perform_job(StockCards, %{})
    assert [%{front: "Pergunta 1 do card", origin: "ia"}] = Repo.all(Cards.Card)
    assert_enqueued(worker: StockCards)

    # Card fora de uso não conta nem aparece, mas continua guardado.
    [card] = Repo.all(Cards.Card)
    subject = [card.subject_id]
    user = Ecto.UUID.generate()
    assert [_] = Cards.deck(user, subject)
    card |> Ecto.Changeset.change(is_active: false) |> Repo.update!()
    assert Cards.deck(user, subject) == []
    assert Cards.stock(subject) == %{}

    stub_ai(fn _ -> {:status, 429} end)
    assert {:cancel, _reason} = perform_job(StockCards, %{})
  end
end
