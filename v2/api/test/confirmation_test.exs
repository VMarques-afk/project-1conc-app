defmodule OneConc.ConfirmationTest do
  use OneConc.Case, async: false
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.Confirmation
  alias OneConc.Confirmation.{Arithmetic, Commentary, Formula, Law, Logic}
  alias OneConc.Exams.Question
  alias OneConc.Workers.ConfirmContent

  @law_text "Homicídio simples\nArt. 121. Matar alguém:\nPena - reclusão, de seis a vinte anos."

  defp law_chunk(attrs \\ %{}) do
    id = Ecto.UUID.generate()

    Repo.insert_all("knowledge_chunks", [
      Map.merge(
        %{
          id: Ecto.UUID.dump!(id),
          law_id: "cp",
          subject_tag: "Direito Penal",
          topic_tag: "Crimes contra a vida",
          source_reference: "Código Penal, art. 121",
          content_excerpt: @law_text
        },
        attrs
      )
    ])

    id
  end

  defp question(attrs \\ %{}) do
    %{
      board: "FGV",
      organ: "Elaborada por IA",
      exam_year: 2026,
      subject_tag: "Direito Penal",
      topic_tag: "Crimes contra a vida",
      question_format: "multiple_choice_5",
      statement: "Qual é a pena prevista para o homicídio simples no Código Penal?",
      options:
        for(
          {id, text} <- [
            {"A", "Detenção, de um a três anos"},
            {"B", "Reclusão, de seis a vinte anos"},
            {"C", "Multa"},
            {"D", "Reclusão, de um a dois anos"},
            {"E", "Prisão simples"}
          ],
          do: %{"id" => id, "text" => text}
        ),
      correct_option_ids: ["B"],
      official_commentary: "O art. 121 do Código Penal prevê reclusão de seis a vinte anos.",
      origin: "ia",
      review_status: "verificada_auto",
      area: "direito",
      subject_id: "dir-penal",
      difficulty_b: 0.0,
      discrimination_a: 1.2,
      style_tags: [],
      source_references: ["Código Penal, art. 121"],
      source_model: "gemini-3.5-flash-lite"
    }
    |> Map.merge(attrs)
    |> Question.changeset()
    |> Repo.insert!()
  end

  defp proof(attrs \\ %{}) do
    Map.merge(
      %{
        number: 1,
        source: 1,
        quote: "Pena - reclusão, de seis a vinte anos",
        claims: [
          %{
            text: "reclusão, de seis a vinte anos",
            quote: "reclusão, de seis a vinte anos",
            status: "sustenta",
            why: ""
          }
        ],
        answer: "B",
        ambiguous: false,
        reason: ""
      },
      attrs
    )
  end

  defp stub_motor(
         proof,
         comment \\ %{number: 1, ok: true, problem: "", corrected: ""},
         objection \\ %{}
       ) do
    stub_ai(fn prompt ->
      cond do
        prompt =~ "AUDITORIA DE COMENTÁRIOS" ->
          %{comments: [comment]}

        prompt =~ "CONTESTAÇÃO" ->
          %{
            objections: [
              Map.merge(%{number: 1, said: "", law: "", why: "", wrong: false}, objection)
            ]
          }

        prompt =~ "MOTOR DE CONFIRMAÇÃO" ->
          # O conferente não pode ver o gabarito nem o comentário.
          refute prompt =~ "prevê reclusão de seis"
          %{answers: [proof], items: [proof]}
      end
    end)
  end

  defp run do
    assert :ok = perform_job(ConfirmContent, %{})
    last()
  end

  defp last do
    Repo.one!(
      from c in "confirmations",
        order_by: [desc: c.inserted_at],
        limit: 1,
        select: %{released: c.released, checks: c.checks, errors: c.errors, evidence: c.evidence}
    )
  end

  describe "contas e tabela-verdade" do
    test "a conta é exata, e 1+1=4 nunca passa" do
      assert {:ok, {2, 1}} = Arithmetic.eval("1+1")
      assert {:ok, {1, 6}} = Arithmetic.eval("2*C(5,3)/C(10,3)")
      assert {:ok, {3, 10}} = Arithmetic.eval("0.1 + 0.2")
      assert {:ok, {-7, 1}} = Arithmetic.eval("2 - 3^2")
      assert {:ok, {75_600, 1}} = Arithmetic.eval("A(10,3) * 105")

      for bad <- ["1/0", "2^", "C(2,5)", "9999!", "System.halt()", ""],
          do: assert(:error = Arithmetic.eval(bad))

      wrong = %{
        "kind" => "valor",
        "base" => "1+1",
        "relation" => "igual",
        "options" => [%{"id" => "C", "value" => "4"}]
      }

      assert {:ok, "E"} = Logic.solve(wrong, "true_false_penalty")
    end

    test "equivalência, negação, consequência e quantificadores" do
      solve = fn kind, base, options, format ->
        options = for {id, value} <- options, do: %{"id" => id, "value" => value}
        Logic.solve(%{"kind" => kind, "base" => base, "options" => options}, format)
      end

      choice = "multiple_choice_5"
      judge = "true_false_penalty"

      assert {:ok, "B"} =
               solve.("equivalente", "p -> q", [{"A", "q -> p"}, {"B", "~q -> ~p"}], choice)

      assert {:ok, "A"} = solve.("negacao", "p | q", [{"A", "~p & ~q"}, {"B", "~p | ~q"}], choice)
      assert {:ok, "E"} = solve.("consequencia", "(p -> q) & q", [{"C", "p"}], judge)

      assert {:ok, "B"} =
               solve.("consequencia", "(p -> q) & q", [{"A", "p"}, {"B", "NADA"}], choice)

      assert {:ok, "C"} = solve.("tautologia", "", [{"C", "(p & (p -> q)) -> q"}], judge)
      assert {:ok, "C"} = solve.("negacao", "all(A -> B)", [{"C", "some(A & ~B)"}], judge)
      assert {:ok, "E"} = solve.("negacao", "all(A -> B)", [{"C", "all(A -> ~B)"}], judge)

      # Duas respostas certas, premissas impossíveis ou fórmula inválida: não há resposta.
      assert {:error, _} = solve.("equivalente", "p", [{"A", "p"}, {"B", "~~p"}], choice)
      assert {:error, _} = solve.("consequencia", "p & ~p", [{"C", "q"}], judge)
      assert {:error, _} = solve.("equivalente", "p ->", [{"C", "q"}], judge)
      assert :error = Formula.parse("A & p")
    end
  end

  describe "motor de Direito" do
    test "libera só com trecho real, resposta igual e comentário certo; o carimbo é reaproveitado" do
      law_chunk()
      question()
      stub_motor(proof())

      assert %{released: true, errors: [], checks: checks, evidence: [evidence]} = run()

      assert checks == %{
               "fonte" => 1,
               "trecho" => 1,
               "prova" => 1,
               "gabarito" => 1,
               "comentario" => 1
             }

      assert evidence["reference"] == "Código Penal, art. 121"
      assert String.length(evidence["sha256"]) == 64

      stub_ai(fn _prompt -> flunk("o carimbo ainda vale") end)
      assert {:cancel, _} = perform_job(ConfirmContent, %{})
    end

    test "o carimbo cai quando o texto muda ou a lei sai de vigor" do
      chunk = law_chunk()
      q = question()
      stub_motor(proof())
      run()
      assert [] = Confirmation.next_batch(5)

      Repo.update_all(from(k in "knowledge_chunks", where: k.id == ^Ecto.UUID.dump!(chunk)),
        set: [is_active: false]
      )

      assert [{%{id: id}, _hash}] = Confirmation.next_batch(5)
      assert id == q.id

      Repo.update_all("knowledge_chunks", set: [is_active: true])
      assert [] = Confirmation.next_batch(5)
      Repo.update_all(Question, set: [official_commentary: "Outro comentário."])
      assert [_question] = Confirmation.next_batch(5)
    end

    test "um zero bloqueia, e o erro sai desmembrado" do
      law_chunk()

      for {proof, check, type} <- [
            {%{quote: "Pena - reclusão, de doze a trinta anos"}, "trecho", "trecho_inventado"},
            {%{source: 0, quote: ""}, "prova", "fonte_nao_prova"},
            {%{source: 9}, "prova", "fonte_nao_prova"},
            {%{ambiguous: true, reason: "Duas respostas."}, "prova", "ambigua"},
            {%{answer: "D"}, "gabarito", "gabarito_divergente"},
            {%{claims: []}, "prova", "afirmacao_sem_apoio"},
            {%{source: 0, quote: "", ambiguous: true}, "prova", "fonte_nao_prova"},
            {%{claims: [%{text: "multa", quote: "e multa", status: "sustenta", why: ""}]},
             "prova", "afirmacao_sem_apoio"},
            {%{claims: [%{text: "isenta de pena", status: "nao_diz", why: "Exclui o dolo."}]},
             "prova", "afirmacao_sem_apoio"}
          ] do
        Repo.query!("truncate confirmations")
        Repo.delete_all(Question)
        question()
        stub_motor(proof(proof))

        assert %{released: false, checks: checks, errors: [error]} = run()
        assert checks[check] == 0
        assert checks["comentario"] == nil
        assert %{"type" => ^type, "part" => _, "detail" => _, "needed" => _} = error
      end
    end

    test "a contestação só derruba com as palavras da questão e da lei" do
      law_chunk()

      for {objection, released} <- [
            {%{wrong: true, said: "seis a vinte anos", law: "Matar alguém"}, false},
            {%{wrong: true, said: "seis a vinte anos", law: "doze a trinta anos"}, true},
            # A lei diz a mesma coisa com mais palavras: omitir não é contradizer.
            {%{wrong: true, said: "seis a vinte anos", law: "reclusão, de seis a vinte anos"},
             true},
            {%{wrong: true, said: "isenta de pena", law: "Matar alguém"}, true}
          ] do
        Repo.query!("truncate confirmations")
        Repo.delete_all(Question)
        question()
        stub_motor(proof(), %{number: 1, ok: true, problem: "", corrected: ""}, objection)
        assert %{released: ^released, errors: errors} = run()
        assert Enum.map(errors, & &1["type"]) == if(released, do: [], else: ["contradiz_a_lei"])
      end
    end

    test "comentário errado bloqueia e traz a correção sugerida, sem mexer na questão" do
      law_chunk()
      q = question()

      stub_motor(proof(), %{
        number: 1,
        ok: false,
        problem: "Diz que cabe multa.",
        corrected: "A pena é de reclusão."
      })

      assert %{released: false, errors: [error]} = run()
      assert %{"type" => "comentario_errado", "needed" => "A pena é de reclusão."} = error
      assert Repo.get!(Question, q.id).official_commentary == q.official_commentary
      assert ["Diz que cabe multa."] = Confirmation.lessons("dir-penal")
    end

    test "crítica ao comentário com lei inventada não vale" do
      law_chunk()

      for {law, released} <- [{"de seis a um ano", true}, {"Matar alguém", false}] do
        Repo.query!("truncate confirmations")
        Repo.delete_all(Question)
        question()

        stub_motor(proof(), %{
          number: 1,
          ok: false,
          kind: "lei",
          said: "reclusão de seis a vinte anos",
          law: law,
          problem: "A pena é outra.",
          corrected: ""
        })

        assert %{released: ^released} = run()
      end
    end

    test "matéria sem fonte oficial é bloqueada sem gastar a cota" do
      question(%{source_references: []})
      stub_ai(fn _prompt -> flunk("não devia chamar a IA") end)
      assert %{released: false, errors: [%{"type" => "sem_fonte"}]} = run()
    end

    test "artigo que não existe na lei é apontado" do
      law_chunk()
      assert Law.missing_articles("Veja o art. 121 do Código Penal.") == []

      assert ["art. 999 de Código Penal"] =
               Law.missing_articles("Conforme o art. 999 do Código Penal, cabe multa.")

      # Lei fora do acervo não dá para conferir aqui.
      assert Law.missing_articles("Conforme o art. 999 do Código Civil.") == []
    end
  end

  test "Raciocínio Lógico: a IA não inverte o pedido sem a palavra que inverte" do
    for {statement, inverts, key} <- [
          {"Retirando-se 3 bolas, a probabilidade é inferior a 5%.", "", "E"},
          {"Retirando-se 3 bolas, a probabilidade é inferior a 5%.", "inferior", "E"},
          {"Retirando-se 3 bolas, a probabilidade é inferior a 5%.", "não é", "E"},
          {"Retirando-se 3 bolas, a probabilidade não é inferior a 5%.", "não é", "C"}
        ] do
      Repo.query!("truncate confirmations")
      Repo.delete_all(Question)

      question(%{
        subject_tag: "Raciocínio Lógico",
        subject_id: "pol-rlm",
        question_format: "true_false_penalty",
        statement: statement,
        options: [%{"id" => "C", "text" => "Certo"}, %{"id" => "E", "text" => "Errado"}],
        correct_option_ids: [key],
        official_commentary: nil
      })

      item = %{
        number: 1,
        kind: "valor",
        base: "2*C(5,3)/C(10,3)",
        relation: "menor",
        inverts: inverts,
        options: [%{id: "C", value: "5/100"}],
        quotes: ["3 bolas", "5%"],
        reason: ""
      }

      stub_ai(fn _prompt -> %{items: [item]} end)
      assert %{released: true} = run()
    end
  end

  test "Raciocínio Lógico: número trocado e alternativa pulada não passam" do
    options = [
      %{"id" => "A", "text" => "a lei é constitucional."},
      %{"id" => "B", "text" => "nada se pode concluir sobre a lei."},
      %{"id" => "C", "text" => "a lei não é constitucional."},
      %{"id" => "D", "text" => "a lei não produz efeitos."},
      %{"id" => "E", "text" => "a lei é constitucional e não produz efeitos."}
    ]

    rest = [%{id: "C", value: "~p"}, %{id: "D", value: "~q"}, %{id: "E", value: "p & ~q"}]

    premise = %{kind: "consequencia", base: "(p -> q) & q", relation: "nenhuma"}
    count = %{kind: "valor", base: "3600", relation: "igual"}
    judge = [%{"id" => "C", "text" => "Certo"}, %{"id" => "E", "text" => "Errado"}]

    for {format, options, key, item, values, type} <- [
          {"multiple_choice_5", options, "B", premise, [%{id: "A", value: "p"} | rest], nil},
          {"multiple_choice_5", options, "B", premise, [%{id: "B", value: "NADA"} | rest],
           "calculo_nao_fecha"},
          {"true_false_penalty", judge, "E", count, [%{id: "C", value: "3600"}],
           "trecho_inventado"},
          {"true_false_penalty", judge, "E", count, [%{id: "C", value: "75600"}], nil}
        ] do
      Repo.query!("truncate confirmations")
      Repo.delete_all(Question)

      question(%{
        subject_id: "pol-rlm",
        question_format: format,
        statement: "Se a lei é constitucional, produz efeitos. São 75.600 anagramas.",
        options: options,
        correct_option_ids: [key],
        official_commentary: nil
      })

      item =
        Map.merge(item, %{number: 1, inverts: "", options: values, quotes: ["lei"], reason: ""})

      stub_ai(fn _prompt -> %{items: [item]} end)
      assert %{errors: errors} = run()
      assert Enum.map(errors, & &1["type"]) == List.wrap(type)
    end
  end

  test "Raciocínio Lógico: a IA traduz e o código resolve" do
    question(%{
      subject_tag: "Raciocínio Lógico",
      subject_id: "pol-rlm",
      topic_tag: "Lógica Proposicional",
      question_format: "true_false_penalty",
      statement: "A negação de 'Chove ou venta' é 'Não chove ou não venta'.",
      options: [%{"id" => "C", "text" => "Certo"}, %{"id" => "E", "text" => "Errado"}],
      correct_option_ids: ["C"],
      official_commentary: nil
    })

    translation = %{
      number: 1,
      kind: "negacao",
      base: "p | q",
      relation: "nenhuma",
      inverts: "",
      options: [%{id: "C", value: "~p | ~q"}],
      quotes: ["Chove", "venta"],
      reason: ""
    }

    stub_ai(fn _prompt -> %{items: [translation]} end)

    # O gabarito gravado diz Certo, mas a tabela-verdade diz Errado.
    assert %{released: false, errors: [%{"type" => "gabarito_divergente"}]} = run()
  end

  describe "acionamento" do
    test "quem escreveu nunca confere; sem outro modelo, a questão espera" do
      law_chunk()
      question()
      {:ok, models} = Agent.start_link(fn -> [] end)

      Req.Test.stub(OneConc.HTTP, fn conn ->
        Agent.update(models, &[conn.request_path | &1])
        Plug.Conn.send_resp(conn, 503, "")
      end)

      assert {:cancel, _} = perform_job(ConfirmContent, %{})
      used = models |> Agent.get(& &1) |> Enum.filter(&(&1 =~ "generateContent"))
      assert used != []
      refute Enum.any?(used, &(&1 =~ "gemini-3.5-flash-lite"))
      assert Repo.aggregate("confirmations", :count) == 0
    end

    test "montar uma prova aciona o motor, e nada muda para o aluno" do
      seed_questions("direito", "FGV", 6)
      profile = user_fixture()

      exam =
        profile
        |> conn_for()
        |> post("/api/exams", %{slotId: "diagnostico-direito"})
        |> json_response(201)

      assert exam["status"] == "pronta"
      assert [%{args: %{"ids" => [_ | _]}}] = all_enqueued(worker: ConfirmContent)
    end

    test "o painel mostra o que o motor achou e o que ainda está sem motor" do
      law_chunk()
      question()
      stub_motor(proof(%{answer: "D"}))
      run()

      panel =
        user_fixture() |> admin_conn() |> get("/api/admin/agents") |> json_response(200)

      assert [subject] = panel["confirmation"]["subjects"]
      assert %{"id" => "dir-penal", "total" => 1, "checked" => 1, "released" => 0} = subject
      assert [%{"type" => "gabarito_divergente", "count" => 1}] = subject["errors"]
      assert is_list(panel["confirmation"]["withoutMotor"])
    end

    test "o histórico não pode ser alterado nem apagado" do
      law_chunk()
      question()
      stub_motor(proof())
      run()

      for sql <- ["update confirmations set released = false", "delete from confirmations"] do
        assert_raise Postgrex.Error, ~r/histórico/, fn ->
          Repo.transaction(fn -> Repo.query!(sql) end)
        end
      end
    end
  end

  describe "letras no comentário" do
    test "a letra do gabarito acompanha o embaralhamento e as outras viram outra opção" do
      text =
        "A alternativa A está correta. A alternativa B erra pois a pena é outra. A C ignora o prazo. Na D, falta o dolo."

      assert Commentary.relabel(text, "E") ==
               "A alternativa E está correta. Outra opção erra pois a pena é outra. Outra opção ignora o prazo. Em outra opção, falta o dolo."

      assert Commentary.contradicts?(text, "E")
      refute Commentary.contradicts?(Commentary.relabel(text, "E"), "E")
      assert Commentary.relabel("O art. 5º é claro.", "B") == "O art. 5º é claro."
    end

    test "o conserto do banco guarda a versão anterior e pode ser repetido" do
      q = question(%{official_commentary: "O gabarito é a alternativa A, pela literalidade."})
      assert [_change] = Commentary.repair_all()
      assert Repo.get!(Question, q.id).official_commentary =~ "alternativa B"
      assert [] = Commentary.repair_all()

      assert [%{"official_commentary" => "O gabarito é a alternativa A" <> _}] =
               Repo.all(from r in "content_revisions", select: r.before)
    end
  end
end
