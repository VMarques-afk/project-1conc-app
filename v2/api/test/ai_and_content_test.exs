defmodule OneConc.AiAndContentTest do
  use OneConc.Case
  use Oban.Testing, repo: OneConc.Repo
  alias OneConc.Content.{Knowledge, Review, Reviews}
  alias OneConc.Workers.{LawPulse, WeeklyScout}

  defp chunk_fixture(reference, content, subject \\ "Direito Penal") do
    Knowledge.insert!(%{
      subject_tag: subject,
      topic_tag: "Provas",
      source_reference: reference,
      content_excerpt: content,
      keywords: [],
      norm_code: nil
    })
  end

  defp ask(profile, message \\ "Como funciona a cadeia de custódia da prova?"),
    do:
      profile
      |> conn_for()
      |> post("/api/tutor", %{message: message, screen: "Página de Estudos"})

  describe "tutor" do
    test "responde com o acervo e informa as fontes" do
      chunk_fixture(
        "CPP - Art. 158-A",
        "Considera-se cadeia de custódia o conjunto de procedimentos sobre o vestígio."
      )

      test = self()

      stub_ai(fn prompt ->
        send(test, {:prompt, prompt})
        "É o registro do vestígio."
      end)

      body = user_fixture() |> ask() |> json_response(200)
      assert body == %{"text" => "É o registro do vestígio.", "sources" => ["CPP - Art. 158-A"]}
      assert_received {:prompt, prompt}
      assert prompt =~ "conjunto de procedimentos"
    end

    test "lembra da conversa entre acessos, só do próprio aluno, e apaga quando pedem" do
      test = self()

      stub_ai(fn prompt ->
        send(test, {:prompt, prompt})
        "Resposta do tutor."
      end)

      chunk_fixture("CPP - Art. 158-A", "Cadeia de custódia é o registro do vestígio.")
      profile = user_fixture()
      other = user_fixture()
      profile |> ask() |> json_response(200)
      assert_received {:prompt, _first}

      # A pergunta curta usa a anterior para achar as fontes.
      assert %{"sources" => ["CPP - Art. 158-A"]} =
               profile |> ask("E quem faz isso?") |> json_response(200)

      assert_received {:prompt, prompt}
      assert prompt =~ "Aluno: Como funciona a cadeia de custódia da prova?"
      assert prompt =~ "Tutor: Resposta do tutor."

      history = fn who -> who |> conn_for() |> get("/api/tutor") |> json_response(200) end
      items = history.(profile)["items"]
      assert Enum.map(items, & &1["sender"]) == ~w(student tutor student tutor)
      assert hd(items)["text"] =~ "cadeia de custódia"
      assert history.(other) == %{"items" => []}

      other |> conn_for() |> delete("/api/tutor") |> json_response(200)
      assert length(history.(profile)["items"]) == 4
      profile |> conn_for() |> delete("/api/tutor") |> json_response(200)
      assert history.(profile) == %{"items" => []}
    end

    test "conhece a prova, o plano, os erros e os cards do aluno" do
      test = self()

      Req.Test.stub(OneConc.HTTP, fn conn ->
        {:ok, body, conn} = read_body(conn)

        if String.ends_with?(conn.request_path, ":embedContent"),
          do: send_resp(conn, 503, ""),
          else:
            (
              send(test, {:system, Jason.decode!(body)["systemInstruction"]["parts"]})
              Req.Test.json(conn, gemini("ok"))
            )
      end)

      profile =
        user_fixture(%{area: "policial", exam_date: Date.add(OneConc.Students.today(), 12)})

      {:ok, card} =
        OneConc.Study.Cards.insert(%{
          subject_id: "pol-penal",
          topic: "Legislação Penal Especial",
          kind: "conceito",
          front: "O que é tráfico privilegiado?",
          back: "Causa de diminuição do art. 33, § 4º.",
          origin: "ia"
        })

      {:ok, _} = OneConc.Study.rate_card(profile, card.id, "errei")
      profile |> ask("O que revisar hoje?") |> json_response(200)
      assert_received {:system, [%{"text" => system}]}
      assert system =~ "faltam 12 dias"
      assert system =~ "Reta final"
      assert system =~ "Plano de hoje: "
      assert system =~ "O que é tráfico privilegiado?"
    end

    test "fica bloqueado durante uma prova" do
      seed_questions("direito", "FGV", 6)
      profile = user_fixture()

      %{"id" => id} =
        profile
        |> conn_for()
        |> post("/api/exams", %{slotId: "diagnostico-direito"})
        |> json_response(201)

      profile |> conn_for() |> post("/api/attempts/#{id}/start") |> json_response(200)

      assert %{"error" => %{"code" => "exam_in_progress"}} =
               profile |> ask() |> json_response(409)
    end

    test "respeita o limite diário e avisa quando a IA cai" do
      limits = Application.fetch_env!(:one_conc, :ai_daily_limits)
      Application.put_env(:one_conc, :ai_daily_limits, %{limits | tutor: 2})

      on_exit(fn ->
        Application.put_env(:one_conc, :ai_daily_limits, limits)
      end)

      profile = user_fixture()
      stub_ai(fn _ -> {:status, 500} end)
      assert profile |> ask() |> json_response(503)
      stub_ai(fn _ -> "ok" end)
      assert profile |> ask() |> json_response(200)
      assert profile |> ask() |> json_response(429)
      assert user_fixture() |> ask() |> json_response(200)
    end
  end

  describe "redação" do
    @proposal %{title: "Tema", motivatingContext: "Contexto", commandPrompts: ["a) x", "b) y"]}

    defp propose(profile) do
      stub_ai(fn _ -> @proposal end)

      profile
      |> conn_for()
      |> post("/api/essays/proposal", %{subjectId: "dir-penal"})
      |> json_response(200)
    end

    test "corrige, calcula a nota no servidor e alimenta o motor uma única vez" do
      profile = user_fixture()
      %{"id" => id, "proposal" => %{"targetSubjectId" => "dir-penal"}} = propose(profile)

      stub_ai(fn _ ->
        %{
          contentMacroScore: 70,
          grammarPenaltyDiscount: 5,
          finalScore: 100,
          criteriaBreakdown: [],
          grammarIssues: ["x"],
          detectedGaps: [
            %{
              subjectId: "dir-penal",
              topic: "Teoria do Crime",
              keywords: ["dolo"],
              descriptionPtBr: "faltou"
            },
            %{subjectId: "inventada"}
          ],
          overallSynthesisPtBr: "ok"
        }
      end)

      body = %{text: String.duplicate("Texto da redação. ", 20), modality: "typed"}

      report =
        profile |> conn_for() |> post("/api/essays/#{id}/evaluate", body) |> json_response(200)

      assert %{
               "finalScore" => 65.0,
               "maxScore" => 100,
               "detectedGaps" => [%{"subjectId" => "dir-penal"}]
             } = report

      assert ^report =
               profile
               |> conn_for()
               |> post("/api/essays/#{id}/evaluate", body)
               |> json_response(200)

      assert Repo.aggregate("user_attempt_telemetry", :count) == 1

      assert user_fixture()
             |> conn_for()
             |> post("/api/essays/#{id}/evaluate", body)
             |> json_response(404)
    end

    test "resposta sem nota vira erro, nunca nota inventada" do
      profile = user_fixture()
      %{"id" => id} = propose(profile)
      stub_ai(fn _ -> %{overallSynthesisPtBr: "bom"} end)
      body = %{text: String.duplicate("Texto da redação. ", 20)}

      assert profile
             |> conn_for()
             |> post("/api/essays/#{id}/evaluate", body)
             |> json_response(502)

      assert profile
             |> conn_for()
             |> post("/api/essays/transcribe", %{image: "x", mimeType: "text/html"})
             |> json_response(422)
    end
  end

  describe "leis" do
    defp senate(conn, norms) do
      Req.Test.json(conn, %{ListaDocumento: %{documentos: %{documento: norms}}})
    end

    defp norm(id, summary),
      do: %{
        id: "447",
        norma: id,
        normaNome: "Lei nº #{id}",
        ementa: summary,
        tipo: "LEI-n",
        numero: "1",
        anoassinatura: "2026",
        dataassinatura: "20/12/2026"
      }

    defp stub_world(norms, ai) do
      Req.Test.stub(OneConc.HTTP, fn conn ->
        cond do
          conn.host == "legis.senado.leg.br" ->
            if conn.query_string =~ "tipo=LEI",
              do: senate(conn, norms),
              else: Req.Test.json(conn, %{ListaDocumento: %{}})

          conn.request_path =~ "embedContent" ->
            send_resp(conn, 503, "")

          true ->
            Req.Test.json(conn, gemini(ai))
        end
      end)
    end

    @draft %{
      isRelevantForExams: true,
      subject: "Direito Penal",
      topic: "Provas",
      keywords: ["custódia"],
      summary: "Muda a custódia.",
      previousRule: "antes",
      newRule: "depois",
      content: "Nova regra da custódia."
    }

    test "norma nova vai para revisão e só é publicada depois da aprovação" do
      chunk_fixture("CPP - Art. 158-A", "Regra antiga da custódia")
      chunk_fixture("CPP - Art. 155", "Outra regra sobre provas")

      stub_world(
        [
          norm("LEI-1-2026", "Altera o Código de Processo Penal"),
          norm("LEI-2-2026", "Institui o Dia do Código")
        ],
        @draft
      )

      assert :ok = perform_job(LawPulse, %{})
      assert :ok = perform_job(LawPulse, %{})
      assert [%{external_id: "LEI-1-2026", status: "pendente"}] = Repo.all(Review)

      profile = user_fixture()

      journal = fn ->
        (profile |> conn_for() |> get("/api/journal") |> json_response(200))["items"]
      end

      assert journal.() == []

      admin = user_fixture()

      %{"items" => [item]} =
        admin |> admin_conn() |> get("/api/admin/reviews") |> json_response(200)

      old =
        Enum.find(item["supersededCandidates"], &(&1["sourceReference"] == "CPP - Art. 158-A"))

      body = %{payload: %{newRule: "texto conferido"}, supersededIds: [old["id"]]}

      assert admin
             |> admin_conn()
             |> post("/api/admin/reviews/#{item["id"]}/approve", body)
             |> json_response(200)

      assert admin
             |> admin_conn()
             |> post("/api/admin/reviews/#{item["id"]}/approve", body)
             |> json_response(409)

      assert [%{"newRule" => "texto conferido", "section" => "Legislação"}] = journal.()

      references =
        (profile |> conn_for() |> get("/api/library") |> json_response(200))["items"]
        |> Enum.map(& &1["sourceReference"])

      assert "CPP - Art. 155" in references and "Lei nº LEI-1-2026" in references
      refute "CPP - Art. 158-A" in references
    end

    test "falha de verdade quando o Senado ou a chave não respondem" do
      Req.Test.stub(OneConc.HTTP, &send_resp(&1, 500, ""))
      assert {:error, message} = perform_job(LawPulse, %{})
      assert message =~ "Senado"

      key = Application.get_env(:one_conc, :gemini_api_key)
      Application.put_env(:one_conc, :gemini_api_key, nil)
      on_exit(fn -> Application.put_env(:one_conc, :gemini_api_key, key) end)
      assert {:error, "GEMINI_API_KEY não configurada"} = perform_job(LawPulse, %{})
      assert {:error, _} = perform_job(WeeklyScout, %{})
    end

    test "aprovação incompleta é recusada e nada é publicado" do
      Reviews.enqueue!(%{
        kind: "lei",
        external_id: "LEI-9",
        title: "Lei 9",
        payload: %{"subject" => "Direito Penal"}
      })

      review = Repo.one!(Review)
      admin = user_fixture()

      assert admin
             |> admin_conn()
             |> post("/api/admin/reviews/#{review.id}/approve", %{})
             |> json_response(422)

      assert Repo.aggregate("legislative_daily_alerts", :count) == 0
      assert Repo.reload!(review).status == "pendente"
    end
  end

  test "edital encontrado pela varredura aparece só depois de aprovado" do
    page =
      "<html><script>x()</script><p>#{String.duplicate("Concurso da Polícia Federal com vagas. ", 10)}</p></html>"

    Req.Test.stub(OneConc.HTTP, fn conn ->
      cond do
        conn.host == "www.pciconcursos.com.br" ->
          conn |> put_resp_content_type("text/html") |> send_resp(200, page)

        conn.host == "generativelanguage.googleapis.com" ->
          Req.Test.json(
            conn,
            gemini(%{
              items: [
                %{
                  title: "PF — Agente",
                  organ: "PF",
                  board: "Cebraspe",
                  examYear: 2026,
                  status: "aberto",
                  track: "policial",
                  requirements: "Superior",
                  subjects: []
                }
              ]
            })
          )

        true ->
          send_resp(conn, 403, "")
      end
    end)

    assert :ok = perform_job(WeeklyScout, %{})
    review = Repo.one!(from r in Review, where: r.status == "pendente")
    profile = user_fixture(%{area: "policial"})

    editais = fn ->
      (profile |> conn_for() |> get("/api/editais") |> json_response(200))["items"]
    end

    assert editais.() == []
    assert {:ok, _} = Reviews.approve(profile.user_id, review.id, nil, nil)
    assert [%{"title" => "PF — Agente", "status" => "Aberto"}] = editais.()
  end

  test "importação do projeto atual separa questões de IA e pode ser repetida" do
    options = for id <- ~w(A B C D E), do: %{id: id, text: "texto #{id}"}

    question = fn n, extra ->
      Map.merge(
        %{
          board: "FGV",
          organ: "TJ",
          exam_year: 2024,
          subject_tag: "Direito Penal",
          topic_tag: "Provas",
          question_format: "multiple_choice_5",
          statement: "Enunciado original número #{n} da prova.",
          options: options,
          correct_option_ids: ["B"],
          style_tags: []
        },
        extra
      )
    end

    data = %{
      "past_real_exam_items" => [
        question.(1, %{}),
        question.(2, %{style_tags: ["direito", "ia_validada"]}),
        question.(3, %{correct_option_ids: []}),
        question.(4, %{
          question_format: "true_false_penalty",
          options: [%{id: "A", text: "Certo"}, %{id: "B", text: "Errado"}]
        })
      ],
      "knowledge_chunks" => [
        %{
          subject_tag: "Direito Penal",
          topic_tag: "T",
          source_reference: "CP - Art. 1",
          content_excerpt: "Não há crime sem lei anterior.",
          keywords: []
        }
      ],
      "catalog_exam_editais" => [
        %{
          slug: "pf-2021",
          title: "PF",
          organ: "PF",
          board: "Cebraspe",
          exam_year: 2021,
          status: "historico",
          content_hash: "h",
          blueprint_json: %{subjects: [%{name: "Penal"}]},
          category_track: "policial"
        }
      ],
      "legislative_daily_alerts" => []
    }

    Req.Test.stub(OneConc.HTTP, fn conn ->
      if conn.host == "antigo.supabase.co" do
        "GET" = conn.method
        Req.Test.json(conn, Map.fetch!(data, Path.basename(conn.request_path)))
      else
        send_resp(conn, 503, "")
      end
    end)

    first = OneConc.LegacyImport.run("https://antigo.supabase.co", "publicavel")
    assert first.questoes == %{importadas: 3, invalidas: 1}
    assert first.acervo == %{importadas: 1}
    assert first.editais == %{importadas: 1, ja_existiam: 0}

    statuses =
      Repo.all(
        from q in OneConc.Exams.Question,
          order_by: q.statement,
          select: {q.origin, q.review_status, q.correct_option_ids}
      )

    assert statuses == [
             {"prova_real", "aprovada", ["B"]},
             {"ia", "pendente", ["B"]},
             {"prova_real", "aprovada", ["E"]}
           ]

    second = OneConc.LegacyImport.run("https://antigo.supabase.co", "publicavel")
    assert second.questoes == %{ja_existiam: 3, invalidas: 1}
    assert second.acervo == %{ja_existiam: 1}
  end

  test "saúde" do
    assert build_conn() |> get("/health/ready") |> json_response(200) == %{"status" => "ok"}
  end
end
