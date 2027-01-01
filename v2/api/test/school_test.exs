defmodule OneConc.SchoolTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.{School, Students}
  alias OneConc.Content.Overruled
  alias OneConc.School.{Lesson, Pace, Placement, Professor, Progress, Review, Syllabus}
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
    long = String.duplicate("O fato típico é a conduta descrita na lei penal. ", 20)

    %{
      title: "O que é crime",
      goal: "Identificar os elementos do crime.",
      blocks:
        for(
          n <- 1..3,
          do: %{
            title: "Bloco #{n}",
            opening: "Você já viu isto?",
            explanation: long,
            figure: %{
              type: "fluxo",
              title: "Como funciona",
              items: [
                %{icon: "lei", label: "Conduta", text: "Alguém age."},
                %{icon: "inventado", label: "Resultado", text: "Algo muda."}
              ]
            },
            example: "Exemplo.",
            detail: "A origem da regra.",
            solved: %{question: "Caso?", steps: ["Passo um."], conclusion: "Logo, típico."},
            pitfall: "A banca troca dolo por culpa.",
            terms: [%{term: "Tipo", meaning: "Descrição na lei."}],
            remember: "Sem conduta não há crime.",
            task: task("Tarefa do bloco #{n}?"),
            reinforcements:
              for(
                r <- 1..2,
                do: %{
                  explanation: "REFORÇO #{r}: pense em uma receita, em que cada parte é exigida.",
                  example: "Outro exemplo.",
                  task:
                    task("Pergunta do reforço #{r} do bloco #{n}?", %{
                      options: ["correta #{r}", "errada um", "errada dois"]
                    })
                }
              )
          }
        ),
      challenge: [
        task("Desafio número um?", %{page: 2}),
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
            "ordenar" ->
              Enum.map(~w(cogitação preparação execução), &options[&1])

            "julgar" ->
              [1]

            _choice ->
              [Enum.find_value(options, fn {t, n} -> if t =~ ~r/^correta/, do: n end)]
          end

        %{id: id, answer: answer, ambiguous: false}
      end

    %{tasks: tasks, wrongBlocks: wrong_blocks}
  end

  # O revisor final vê o gabarito e aprova tudo, menos as perguntas em `wrong`.
  defp review(prompt, wrong \\ [], attrs \\ %{}) do
    tasks =
      for [_, id] <- Regex.scan(~r/^PERGUNTA (\w+) \(/m, prompt),
          do: %{id: id, ok: id not in wrong, reason: ""}

    Map.merge(%{tasks: tasks, errors: [], writing: []}, attrs)
  end

  defp write_lessons(wrong_blocks \\ []) do
    stub_ai(fn prompt ->
      cond do
        prompt =~ "revisor final de um livro" -> review(prompt)
        prompt =~ "PLANO DE ENSINO" -> raw_plan()
        prompt =~ "Confira com rigor esta aula" -> solve(prompt, wrong_blocks)
        true -> raw_lesson()
      end
    end)
  end

  defp raw_plan(pages \\ 6) do
    %{
      levels:
        for(
          n <- 1..3,
          do: %{
            goal: "Meta #{n}",
            pages:
              for(p <- 1..pages//1, do: %{title: "Ideia #{n}.#{p}", points: ["Ponto #{n}.#{p}"]})
          }
        )
    }
  end

  defp open(profile, level \\ nil),
    do:
      profile
      |> conn_for()
      |> post("/api/school/lessons", %{subjectId: @subject, topic: @topic, level: level})

  defp ready(profile, level \\ nil) do
    write_lessons()
    assert %{"status" => "preparando"} = profile |> open(level) |> json_response(202)
    # Perguntar de novo não cria outra tarefa nem gasta a cota.
    assert %{"status" => "preparando"} = profile |> open(level) |> json_response(202)
    assert [job] = all_enqueued(worker: CreateLesson)
    assert :ok = perform_job(CreateLesson, job.args)
    Repo.delete_all(Oban.Job)

    assert %{"status" => "pronta", "lesson" => lesson} =
             profile |> open(level) |> json_response(200)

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
    assert %{depth: "completa", levels: 1, fits: 20} = choose.(50, 60)
    # Com tempo, o aluno passa pelos três níveis de cada tópico.
    assert %{depth: "completa", levels: 3, fits: 20} = choose.(90, 60)
    assert %{depth: "detalhada", levels: 3, fits: 20} = choose.(300, 60)
    # Quem estuda mais por dia aprofunda mais no mesmo prazo.
    assert %{depth: "rapida"} = choose.(25, 60)
    assert %{depth: "completa"} = choose.(25, 240)
    assert %{depth: "completa", levels: 3, fits: 20} = choose.(nil, 60)
  end

  test "a aula nunca traz o gabarito, e a trilha mostra o próximo passo" do
    profile = user_fixture()
    lesson = ready(profile)
    # Duas metades de três páginas, escritas e conferidas em separado.
    assert length(lesson["blocks"]) == 6
    assert length(lesson["challenge"]) == 8
    text = Jason.encode!(lesson)
    refute text =~ "SECRETA"
    refute text =~ "Pense no conceito"
    refute text =~ "\"answer\""
    # O reforço só aparece para quem errar.
    refute text =~ "REFORÇO"

    assert %{"figure" => %{"type" => "fluxo", "items" => [_, %{"icon" => "livro"}]}} =
             hd(lesson["blocks"])

    trail = profile |> conn_for() |> get("/api/school") |> json_response(200)
    assert %{"topic" => @topic, "status" => "em_andamento"} = trail["next"]
    assert trail["pace"]["depth"] == "completa"
    assert trail["forecast"]["confidence"] == "baixa"
  end

  test "errou: vem outra explicação e outra pergunta, até acabarem os reforços" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)
    [{"b1", questions}, {"b2", second} | _] = Lesson.pages(Repo.get!(Lesson, id))
    assert ~w(b1 b1r1 b1r2) == Enum.map(questions, &elem(&1, 0))
    right = Map.new(questions ++ second, fn {k, t} -> {k, t["answer"]} end)
    wrong = fn key -> if right[key] == [1], do: [2], else: [1] end

    # Não dá para pular para a pergunta do reforço.
    assert profile
           |> conn_for()
           |> post("/api/school/lessons/#{id}/tasks/b1r1", %{answer: right["b1r1"]})
           |> json_response(404)

    assert %{
             "done" => false,
             "correct" => false,
             "explanation" => "EXPLICAÇÃO-SECRETA",
             "reinforcement" => %{
               "explanation" => "REFORÇO 1" <> _,
               "question" => %{"id" => "b1r1"} = next
             }
           } = answer(profile, id, "b1", wrong.("b1"))

    refute Map.has_key?(next, "answer")

    # Clique repetido não gasta a pergunta seguinte.
    assert %{"tries" => 1, "done" => false} = answer(profile, id, "b1", right["b1"])

    assert %{"reinforcement" => %{"explanation" => "REFORÇO 2" <> _}} =
             answer(profile, id, "b1r1", wrong.("b1r1"))

    assert %{"done" => true, "correct" => false, "reinforcement" => nil, "answer" => [_]} =
             answer(profile, id, "b1r2", wrong.("b1r2"))

    # Acertou no reforço: a página termina com sucesso e a situação sobrevive a recarregar.
    answer(profile, id, "b2", wrong.("b2"))

    assert %{"done" => true, "correct" => true, "tries" => 2} =
             answer(profile, id, "b2r1", right["b2r1"])

    %{"lesson" => %{"blocks" => [_, page | _]}} = profile |> open() |> json_response(200)
    assert %{"done" => true, "question" => %{"id" => "b2r1"}} = page["feedback"]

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

    for {page, [{_, t} | _]} <- Lesson.pages(Repo.get!(Lesson, id)),
        do: answer(profile, id, page, t["answer"])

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

    assert %{"status" => "avancar", "level" => 2} = trail(profile)["next"]
    Repo.update_all(Progress, set: [review_at: DateTime.add(DateTime.utc_now(), -1, :hour)])
    assert %{"status" => "revisar", "topic" => @topic} = trail(profile)["next"]
  end

  test "já sei: acertar o desafio pula a aula; errar não entrega nada" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)
    right = answers(id)
    partial = Map.drop(right, ~w(d1 d2 d3))

    assert %{"mode" => "ja_sei", "passed" => false, "tasks" => tasks} =
             finish(profile, id, partial)

    assert Enum.all?(tasks, &(&1["correct"] == nil and &1["answer"] == nil))
    assert %{"mode" => "ja_sei", "passed" => true} = finish(profile, id, right)
    assert %{"done" => 0, "next" => %{"level" => 2, "passed" => [1]}} = trail(profile)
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

  test "a reescrita sabe o que o conferente reprovou, e sobrecarga da IA não derruba a aula" do
    {:ok, calls} = Agent.start_link(fn -> 0 end)

    Req.Test.stub(OneConc.HTTP, fn conn ->
      Agent.update(calls, &(&1 + 1))
      Plug.Conn.send_resp(conn, 503, "{}")
    end)

    args = %{subject_id: @subject, topic: @topic, depth: "rapida", level: 1}
    assert {:cancel, _} = perform_job(CreateLesson, args)
    # Três rodadas pelos modelos, e só então desiste.
    assert Agent.get(calls, & &1) >= 6

    stub_ai(fn prompt ->
      cond do
        prompt =~ "revisor final de um livro" ->
          review(prompt)

        prompt =~ "PLANO DE ENSINO" ->
          raw_plan()

        prompt =~ "Confira com rigor esta aula" ->
          if Agent.get_and_update(calls, &{&1, -1}) == -1,
            do: solve(prompt, []),
            else: prompt |> solve([1]) |> Map.put(:problems, ["O prazo citado não existe."])

        true ->
          if Agent.get(calls, & &1) == -1, do: assert(prompt =~ "O prazo citado não existe.")
          raw_lesson()
      end
    end)

    assert :ok = perform_job(CreateLesson, args)
  end

  test "o revisor devolve só os acentos: frase com outra mudança é ignorada" do
    alias OneConc.School.Accents

    raw = %{
      "type" => "situacao",
      "a" => "A investigacao nao acabou.",
      "b" => ["Voce nao pode recusar.", 7]
    }

    stub_ai(fn prompt ->
      assert prompt =~ "REVISÃO DE ACENTOS"
      refute prompt =~ "situacao"

      [_, _, json] = Regex.run(~r/(mudam\.\s+)(\[.*\])/s, prompt)

      items =
        for %{"n" => n, "text" => text} <- Jason.decode!(json) do
          fixed =
            if text =~ "investigacao",
              do: "A investigação não acabou.",
              else: "Você pode recusar."

          %{n: n, text: fixed}
        end

      %{items: items}
    end)

    assert Accents.restore(raw, "teste") == %{
             raw
             | "a" => "A investigação não acabou."
           }

    # Texto já acentuado não gasta a cota.
    stub_ai(fn _prompt -> flunk("não devia chamar a IA") end)
    assert Accents.restore(%{"a" => "A investigação não acabou."}, "teste")
  end

  test "reforço que repete a resposta da pergunta anterior é recusado" do
    raw = raw_lesson()
    same = fn b -> %{b | reinforcements: Enum.map(b.reinforcements, &%{&1 | task: b.task})} end

    stub_ai(fn prompt ->
      cond do
        prompt =~ "revisor final de um livro" -> review(prompt)
        prompt =~ "PLANO DE ENSINO" -> raw_plan()
        prompt =~ "Confira com rigor esta aula" -> solve(prompt, [])
        true -> %{raw | blocks: Enum.map(raw.blocks, same)}
      end
    end)

    args = %{subject_id: @subject, topic: @topic, depth: "completa"}
    assert {:cancel, _} = perform_job(CreateLesson, args)
  end

  test "a revisão final tira a pergunta errada e corrige a escrita" do
    raw = raw_lesson()
    typo = fn b -> %{b | remember: "Sem condutta há licenças de crime."} end

    stub_ai(fn prompt ->
      cond do
        prompt =~ "revisor final de um livro" ->
          assert prompt =~ "GABARITO: correta"

          review(prompt, ["d1"], %{
            writing: [%{wrong: "condutta há licenças", right: "conduta há hipótese"}]
          })

        prompt =~ "PLANO DE ENSINO" ->
          raw_plan()

        prompt =~ "Confira com rigor esta aula" ->
          solve(prompt, [])

        true ->
          %{raw | blocks: Enum.map(raw.blocks, typo)}
      end
    end)

    args = %{subject_id: @subject, topic: @topic, depth: "rapida", level: 1}
    assert :ok = perform_job(CreateLesson, args)

    [lesson] = Repo.all(Lesson)
    assert length(lesson.content["challenge"]) == length(raw.challenge) - 1
    assert Enum.all?(lesson.content["blocks"], &(&1["remember"] =~ "Sem conduta há hipótese"))
    assert Review.pending() == []
  end

  test "capítulo no ar é revisado: o corrigido vira versão nova e o reprovado sai do ar" do
    write_lessons()
    args = %{subject_id: @subject, topic: @topic, depth: "detalhada", level: 1}
    assert :ok = perform_job(CreateLesson, args)
    [lesson] = Repo.all(Lesson)

    old = Map.delete(lesson.content, "reviewed")
    lesson |> Ecto.Changeset.change(content: old) |> Repo.update!()
    assert [lesson] = Review.pending()

    profile = user_fixture()
    profile |> open(1) |> json_response(200)

    # Sem resposta da IA, nada muda.
    stub_ai(fn _prompt -> {:status, 503} end)
    assert {:error, _} = Review.recheck(lesson)
    assert [_] = Review.pending()

    stub_ai(&review/1)
    assert :intact = Review.recheck(lesson)
    assert Review.pending() == []
    [active] = Repo.all(from l in Lesson, where: l.is_active)
    refute active.id == lesson.id
    # As respostas do aluno acompanham a versão nova.
    assert Repo.one(Progress).lesson_id == active.id

    # Sem correção aplicável, sai do ar. Com uma, outro modelo relê o capítulo corrigido.
    {:ok, calls} = Agent.start_link(fn -> 0 end)

    error = %{
      page: 1,
      excerpt: "Para ir mais fundo: A origem da regra",
      fixed: "A origem da norma",
      reason: "é norma"
    }

    fixing = fn prompt ->
      if Agent.get_and_update(calls, &{&1, &1 + 1}) == 0 do
        review(prompt, [], %{errors: [error]})
      else
        assert prompt =~ "A origem da norma"
        review(prompt)
      end
    end

    failing =
      &review(&1, [], %{
        errors: [%{page: 1, excerpt: "típico", fixed: "", reason: "não é assim"}]
      })

    stub_ai(fixing)
    assert :fixed = Review.recheck(active)
    assert Agent.get(calls, & &1) == 2
    [active] = Repo.all(from l in Lesson, where: l.is_active)
    assert hd(active.content["blocks"])["detail"] == "A origem da norma."

    stub_ai(failing)
    assert {:retired, [problem]} = Review.recheck(active)
    assert problem =~ "não é assim"
    refute Repo.exists?(from l in Lesson, where: l.is_active)
  end

  test "regra derrubada pelo STF não entra em capítulo, e a fonte avisa quem escreve" do
    law =
      "Parágrafo único. O concurso de preferência se verifica na ordem: I - União; III - Municípios."

    assert Overruled.annotate(law) =~ "ADPF 357"

    assert Overruled.annotate("A União pode instituir impostos.") ==
             "A União pode instituir impostos."

    assert Overruled.violation("O STF, na ADPF 357, derrubou a ordem de preferência da União.") ==
             nil

    raw = raw_lesson()

    stub_ai(fn prompt ->
      cond do
        prompt =~ "revisor final de um livro" -> flunk("nem precisa perguntar")
        prompt =~ "PLANO DE ENSINO" -> raw_plan()
        prompt =~ "Confira com rigor esta aula" -> solve(prompt, [])
        true -> %{raw | blocks: Enum.map(raw.blocks, &%{&1 | detail: law})}
      end
    end)

    args = %{subject_id: @subject, topic: @topic, depth: "rapida", level: 1}
    assert {:cancel, _} = perform_job(CreateLesson, args)
  end

  test "uma frase sem acentos no meio do texto certo é percebida" do
    assert Lesson.unaccented_part?(%{
             "blocks" => [%{"detail" => "Regras gerais de licitacoes e seguranca."}]
           })

    refute Lesson.unaccented_part?(%{
             "detail" => "A licitação dá segurança. SELECT * FROM transacoes"
           })
  end

  test "capítulo pronto serve a todos os ritmos, sem escrever outra versão" do
    write_lessons()
    args = %{subject_id: @subject, topic: @topic, depth: "detalhada", level: 1}
    assert :ok = perform_job(CreateLesson, args)

    # Com a prova perto, o ritmo pediria uma aula rápida.
    profile = user_fixture(%{exam_date: Date.add(Students.today(), 10)})
    assert %{"status" => "pronta"} = profile |> open(1) |> json_response(200)
    assert all_enqueued(worker: CreateLesson) == []
  end

  test "aula sem acentos é recusada antes de gastar a conferência" do
    stub_ai(fn prompt ->
      refute prompt =~ "Confira com rigor esta aula"

      if prompt =~ "PLANO DE ENSINO",
        do: raw_plan(),
        else: %{
          raw_lesson()
          | goal: "Saber o que nao e crime.",
            title: "Investigacao e Acao: voce sabe?"
        }
    end)

    args = %{subject_id: @subject, topic: @topic, depth: "completa"}
    assert {:cancel, _} = perform_job(CreateLesson, args)
    assert Repo.aggregate(Lesson, :count) == 0
  end

  test "livros: disciplinas do plano e de base, e o capítulo de base não consulta o acervo" do
    profile = user_fixture()

    %{"books" => books} =
      profile |> conn_for() |> get("/api/school/books") |> json_response(200)

    assert Enum.any?(books, &(&1["id"] == @subject and &1["group"] == "edital"))
    base = Enum.find(books, &(&1["id"] == "base-matematica"))
    %{"topic" => topic, "status" => "nova"} = hd(base["topics"])
    write_lessons()

    open = fn ->
      profile
      |> conn_for()
      |> post("/api/school/lessons", %{subjectId: "base-matematica", topic: topic})
    end

    assert open.() |> json_response(202)
    [job] = all_enqueued(worker: CreateLesson)
    assert :ok = perform_job(CreateLesson, job.args)
    assert %{"lesson" => %{"sources" => []}} = open.() |> json_response(200)
  end

  test "aula no formato antigo é reescrita quando o aluno volta" do
    profile = user_fixture()
    %{"id" => id} = ready(profile)
    content = Repo.get!(Lesson, id).content
    Repo.update_all(Lesson, set: [content: Map.delete(content, "version")])
    Repo.delete_all(Oban.Job)
    assert %{"status" => "preparando"} = profile |> open() |> json_response(202)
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
    assert %{"status" => "preparando"} = profile |> open(1) |> json_response(202)
    assert %{"passed" => [1]} = trail(profile)["next"]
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

    # Enquanto ela não termina, nenhuma outra ocupa a vaga dos alunos.
    assert {:cancel, _} = perform_job(StockLessons, %{})
    Repo.update_all(Oban.Job, set: [state: "cancelled", cancelled_at: DateTime.utc_now()])

    # Com a chave paga, várias de uma vez, todas diferentes.
    old = Application.fetch_env!(:one_conc, :lesson_stock)
    on_exit(fn -> Application.put_env(:one_conc, :lesson_stock, old) end)
    Application.put_env(:one_conc, :lesson_stock, %{daily: 3, batch: 4})
    assert :ok = perform_job(StockLessons, %{})
    topics = for job <- all_enqueued(worker: CreateLesson), do: job.args["topic"]
    # O limite do dia também vale.
    assert length(topics) == 2 and length(Enum.uniq([first | topics])) == 3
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
    # As opções são embaralhadas, então a explicação não pode citar a posição.
    assert build.(%{explanation: "A alternativa correta é a terceira."}) == nil
    assert build.(%{explanation: "A segunda alternativa está certa."}) == nil
    assert build.(%{explanation: "Esta alternativa é a certa por ser típica."})

    assert %{"options" => options, "answer" => order} =
             build.(%{type: "ordenar", options: ~w(um dois tres)})

    assert Enum.map(order, &Enum.at(options, &1 - 1)) == ~w(um dois tres)
    refute order == [1, 2, 3]
  end

  test "quadrinho só com pessoas; com objeto falando, vira mapa" do
    figure = fn who ->
      Lesson.build_figure(%{
        "type" => "cena",
        "title" => "Conversa",
        "items" => [
          %{"icon" => "aluna", "label" => "Lia", "text" => "Oi."},
          %{"icon" => "professora", "label" => who, "text" => "Olá."}
        ]
      })
    end

    assert %{"type" => "cena"} = figure.("Professora")
    assert %{"type" => "mapa", "items" => [%{"icon" => "livro"} | _]} = figure.("Porta 80")
    assert Lesson.build_figure(%{"type" => "foto", "title" => "x", "items" => []}) == nil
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

  # --- Professor ----------------------------------------------------------------------------

  defp read_pages(profile, id),
    do:
      for(
        {page, [{_, t} | _]} <- Lesson.pages(Repo.get!(Lesson, id)),
        do: answer(profile, id, page, t["answer"])
      )

  test "passar no desafio abre o nível seguinte, e só o nível mais alto pede revisão" do
    profile = user_fixture()
    %{"id" => first, "level" => 1, "levelName" => "Fundamentos"} = ready(profile)
    read_pages(profile, first)

    assert %{"level" => 1, "advice" => %{"action" => "avancar", "level" => 2}} =
             finish(profile, first, answers(first))

    # Sem pedir nível, o Professor já manda para o próximo.
    %{"id" => second, "level" => 2, "professor" => %{"passed" => [1]}} = ready(profile)
    assert second != first
    read_pages(profile, second)

    assert %{"advice" => %{"action" => "avancar", "level" => 3}} =
             finish(profile, second, answers(second))

    assert [%{review_at: nil}, %{review_at: %DateTime{}}] =
             Repo.all(from p in Progress, order_by: p.level)

    %{"id" => third, "level" => 3} = ready(profile)
    read_pages(profile, third)
    assert %{"advice" => %{"action" => "concluir"}} = finish(profile, third, answers(third))
    assert %{"done" => 1} = trail(profile)
    # Um plano de ensino serviu aos três níveis.
    assert Repo.aggregate(Syllabus, :count) == 1
  end

  test "quem erra sabe o que reler; se insiste em um nível alto demais, volta à base" do
    profile = user_fixture()
    %{"id" => id} = ready(profile, 2)
    read_pages(profile, id)

    assert %{"advice" => %{"action" => "rever", "pages" => [2], "text" => text}} =
             finish(profile, id, Map.drop(answers(id), ~w(d1 d2 d3)))

    assert text =~ "página 2"
    assert %{"advice" => %{"action" => "voltar", "level" => 1}} = finish(profile, id, %{})
    assert profile |> open(7) |> json_response(404)
  end

  test "o capítulo traz o aprofundamento, a questão resolvida e a pegadinha" do
    [page | _] = ready(user_fixture())["blocks"]

    assert %{
             "detail" => "A origem da regra.",
             "pitfall" => "A banca troca dolo por culpa.",
             "solved" => %{"steps" => ["Passo um."], "conclusion" => "Logo, típico."}
           } = page
  end

  test "aula rasa ou plano incompleto são recusados" do
    raw = raw_lesson()
    short = String.duplicate("Texto curto demais para ensinar. ", 4)
    args = %{subject_id: @subject, topic: @topic, depth: "completa", level: 1}

    stub_ai(fn prompt ->
      refute prompt =~ "Confira com rigor esta aula"

      if prompt =~ "PLANO DE ENSINO",
        do: raw_plan(),
        else: %{raw | blocks: Enum.map(raw.blocks, &%{&1 | explanation: short})}
    end)

    assert {:cancel, _} = perform_job(CreateLesson, args)

    Repo.delete_all(Syllabus)
    stub_ai(fn _prompt -> raw_plan(2) end)
    assert {:cancel, _} = perform_job(CreateLesson, args)
    assert Repo.aggregate(Syllabus, :count) == 0
  end

  defp seed_subject(count) do
    for n <- 1..count do
      %{
        board: "CEBRASPE",
        organ: "TESTE",
        exam_year: 2026,
        subject_tag: "Direito Penal",
        subject_id: @subject,
        area: "direito",
        topic_tag: "Tópico #{rem(n, 3)}",
        question_format: "multiple_choice_5",
        statement: "Pergunta de nivelamento número #{n} sobre a teoria do crime?",
        options: for(id <- ~w(A B C D E), do: %{"id" => id, "text" => "Opção #{id}"}),
        correct_option_ids: ["C"],
        official_commentary: "Comentário.",
        origin: "ia",
        review_status: "verificada_auto",
        difficulty_b: Enum.at([-0.8, 0.0, 0.8], rem(n, 3))
      }
      |> OneConc.Exams.Question.changeset()
      |> Repo.insert!()
    end
  end

  defp placement(profile, path \\ "", body),
    do: profile |> conn_for() |> post("/api/school/placements#{path}", body)

  # Responde tudo e devolve o resultado.
  defp run_placement(profile, choose) do
    first = profile |> placement(%{subjectId: @subject}) |> json_response(200)

    Enum.reduce(1..Placement.size(), first, fn n, step ->
      assert %{"status" => "pergunta", "number" => ^n, "question" => question} = step
      refute Jason.encode!(step) =~ ~r/correct|commentary/

      profile
      |> placement("/#{step["id"]}/answers", %{
        questionId: question["id"],
        selectedOption: choose.(Repo.get!(OneConc.Exams.Question, question["id"]))
      })
      |> json_response(200)
    end)
  end

  test "nivelamento: acertar tudo começa no nível de prova; não saber, nos fundamentos" do
    seed_subject(14)
    right = fn question -> hd(question.correct_option_ids) end

    strong = user_fixture()

    assert %{"status" => "resultado", "level" => 3, "correct" => 10, "review" => [item | _]} =
             run_placement(strong, right)

    assert item["correct"] and item["correctOption"] == item["selected"]
    assert %{"level" => 3, "status" => "nova"} = topic_of(strong)
    assert %{level: 3, measured: true} = Professor.level(strong.user_id, @subject)

    weak = user_fixture()
    assert %{"level" => 1, "correct" => 0} = run_placement(weak, fn _question -> nil end)
    assert %{"level" => 1} = topic_of(weak)

    # As perguntas não voltam: sobraram só quatro.
    assert strong |> placement(%{subjectId: @subject}) |> json_response(409)
  end

  defp topic_of(profile),
    do:
      Enum.find(
        trail(profile)["topics"],
        &(&1["subjectId"] == @subject and &1["topic"] == @topic)
      )

  test "nivelamento: retoma, ignora clique repetido e é só do dono" do
    seed_subject(12)
    profile = user_fixture()
    step = profile |> placement(%{subjectId: @subject}) |> json_response(200)
    assert step == profile |> placement(%{subjectId: @subject}) |> json_response(200)

    path = "/#{step["id"]}/answers"
    body = %{questionId: step["question"]["id"], selectedOption: nil}
    assert profile |> placement(path, %{body | selectedOption: "Z"}) |> json_response(422)
    assert user_fixture() |> placement(path, body) |> json_response(404)

    assert %{"number" => 2} = second = profile |> placement(path, body) |> json_response(200)
    assert second == profile |> placement(path, body) |> json_response(200)
    assert profile |> placement(%{subjectId: "base-logica"}) |> json_response(404)
    assert profile |> placement(%{subjectId: "inventada"}) |> json_response(404)
  end

  test "o nível da matéria acompanha os capítulos vencidos e os desafios travados" do
    profile = user_fixture()
    level = fn -> Professor.level(profile.user_id, @subject).level end

    row = fn topic, attrs ->
      Repo.insert!(
        struct!(
          %Progress{user_id: profile.user_id, subject_id: @subject, topic: topic},
          attrs
        )
      )
    end

    assert level.() == 1
    row.("A", %{level: 2, status: "concluida"})
    assert level.() == 1
    row.("B", %{level: 2, status: "concluida"})
    assert level.() == 2
    row.("C", %{level: 2, tries: 2})
    assert level.() == 1
  end

  defp trail(profile), do: profile |> conn_for() |> get("/api/school") |> json_response(200)

  test "revisão encurta com a prova perto" do
    hours = DateTime.diff(School.review_at(4, 8), DateTime.utc_now(), :hour)
    assert hours in 47..48
  end
end
