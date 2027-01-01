defmodule OneConc.SecurityTest do
  use OneConc.Case

  @tables ~w(exam_questions exam_attempts exam_answers essays content_reviews ai_usage study_marks knowledge_chunks
             catalog_exam_editais legislative_daily_alerts news_items student_study_profiles user_attempt_telemetry
             study_time study_cards study_card_reviews tutor_messages
             exam_agents exam_agent_runs ai_usage_events past_exams lessons lesson_progress
             course_plans placements confirmations content_revisions
             board_style_profiles autonomous_scout_runs topic_collective_aggregates oban_jobs)

  describe "token" do
    test "aceita só token válido, do projeto certo e dentro do prazo" do
      profile = user_fixture()
      assert %{"name" => _} = profile |> conn_for() |> get("/api/me") |> json_response(200)

      for bad <- [
            %{"exp" => System.system_time(:second) - 1},
            %{"iss" => "https://outro.supabase.co/auth/v1"},
            %{"aud" => "anon"},
            %{"sub" => "nao-e-uuid"}
          ] do
        assert profile |> conn_for(bad) |> get("/api/me") |> json_response(401)
      end

      assert build_conn() |> get("/api/me") |> json_response(401)
    end

    test "rejeita assinatura adulterada e algoritmo none" do
      [header, payload, _signature] = String.split(token(Ecto.UUID.generate()), ".")
      none = Base.url_encode64(~s({"alg":"none"}), padding: false)

      for forged <- ["#{header}.#{payload}.AAAA", "#{none}.#{payload}.", "lixo", "a.b.c"] do
        assert OneConc.Auth.verify(forged) == {:error, :unauthorized}
      end
    end

    test "valida chaves assimétricas publicadas pelo Supabase" do
      key = JOSE.JWK.generate_key({:ec, "P-256"})
      {_, public} = key |> JOSE.JWK.to_public() |> JOSE.JWK.to_map()
      Req.Test.stub(OneConc.HTTP, &Req.Test.json(&1, %{keys: [Map.put(public, "kid", "k1")]}))

      claims = %{
        "sub" => Ecto.UUID.generate(),
        "aud" => "authenticated",
        "iss" => "https://teste.supabase.co/auth/v1",
        "exp" => System.system_time(:second) + 60
      }

      {_, token} =
        key |> JOSE.JWT.sign(%{"alg" => "ES256", "kid" => "k1"}, claims) |> JOSE.JWS.compact()

      assert {:ok, %{admin?: false}} = OneConc.Auth.verify(token)
    end
  end

  describe "entrada só com e-mail" do
    setup do
      Application.put_env(:one_conc, :email_only_login, true)
      on_exit(fn -> Application.delete_env(:one_conc, :email_only_login) end)
      %{profile: user_fixture(%{email: "Maria@exemplo.com"})}
    end

    defp email_login(email),
      do: build_conn() |> post("/api/auth/email", %{email: email}) |> json_response(200)

    defp with_token(token),
      do: put_req_header(build_conn(), "authorization", "Bearer " <> token)

    test "cadastrado entra na própria conta, sem poder de admin", %{profile: profile} do
      assert %{"registered" => true, "token" => token, "userId" => id} =
               email_login(" maria@EXEMPLO.com ")

      assert id == profile.user_id

      assert %{"userId" => ^id, "isAdmin" => false} =
               token |> with_token() |> get("/api/me") |> json_response(200)

      assert token |> with_token() |> get("/api/admin/reviews") |> json_response(403)
      assert (token <> "x") |> with_token() |> get("/api/me") |> json_response(401)
    end

    test "só o e-mail configurado neste computador vira administrador" do
      user_fixture(%{email: "joao@exemplo.com"})
      Application.put_env(:one_conc, :email_login_admin, "MARIA@exemplo.com ")
      on_exit(fn -> Application.delete_env(:one_conc, :email_login_admin) end)

      for {email, status} <- [{"maria@exemplo.com", 200}, {"joao@exemplo.com", 403}] do
        %{"token" => token} = email_login(email)
        assert token |> with_token() |> get("/api/admin/reviews") |> json_response(status)
      end

      # Sem e-mail configurado, ninguém é administrador, nem quem tem o cadastro sem e-mail.
      Application.put_env(:one_conc, :email_login_admin, nil)
      %{"token" => token} = email_login("maria@exemplo.com")
      assert token |> with_token() |> get("/api/admin/reviews") |> json_response(403)
    end

    test "sem cadastro não recebe acesso" do
      for email <- ["outra@exemplo.com", "", nil, %{"a" => 1}, "%"],
          do: assert(email_login(email) == %{"registered" => false})
    end

    test "desligado, não entra nem aceita acesso antigo" do
      %{"token" => token} = email_login("maria@exemplo.com")
      Application.put_env(:one_conc, :email_only_login, false)

      assert email_login("maria@exemplo.com") == %{"registered" => false}
      assert token |> with_token() |> get("/api/me") |> json_response(401)
    end
  end

  test "o papel de admin não pode ser autodeclarado pelo aluno" do
    profile = user_fixture()

    assert profile
           |> conn_for(%{"user_metadata" => %{"role" => "admin"}})
           |> get("/api/admin/reviews")
           |> json_response(403)

    assert profile |> admin_conn() |> get("/api/admin/reviews") |> json_response(200)
  end

  test "o navegador não lê nem escreve direto em nenhuma tabela" do
    for role <- ~w(anon authenticated),
        table <- @tables,
        privilege <- ~w(SELECT INSERT UPDATE DELETE) do
      %{rows: [[allowed?]]} =
        Repo.query!("select has_table_privilege($1, $2, $3)", [role, "public.#{table}", privilege])

      refute allowed?, "#{role} tem #{privilege} em #{table}"
    end

    %{rows: rows} =
      Repo.query!(
        "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"
      )

    assert List.flatten(rows) -- ["schema_migrations"] == []
  end

  test "um aluno não acessa a prova de outro" do
    seed_questions("direito", "FGV", 6)
    owner = user_fixture()

    %{"id" => id} =
      owner
      |> conn_for()
      |> post("/api/exams", %{slotId: "diagnostico-direito"})
      |> json_response(201)

    other = user_fixture()
    assert other |> conn_for() |> get("/api/attempts/#{id}") |> json_response(404)
    assert other |> conn_for() |> post("/api/attempts/#{id}/start") |> json_response(404)
    assert other |> conn_for() |> post("/api/attempts/#{id}/submit") |> json_response(404)
  end

  test "excluir a conta apaga tudo do aluno" do
    %{rows: rows} =
      Repo.query!("""
      select c.relname from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
      where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
        and not exists (
          select 1 from pg_constraint k
          where k.conrelid = c.oid and k.contype = 'f' and k.confdeltype = 'c'
            and k.confrelid = 'auth.users'::regclass and a.attnum = any(k.conkey))
      """)

    assert rows == [], "tabelas que guardariam dados de contas excluídas: #{inspect(rows)}"
  end

  test "marcações ficam na conta do aluno, não no navegador" do
    profile = user_fixture()
    path = "/api/me/marks/material/pt-t1"

    ids = fn ->
      (profile |> conn_for() |> get("/api/me") |> json_response(200))["completedMaterialIds"]
    end

    for _ <- 1..2,
        do: assert(profile |> conn_for() |> put(path, %{marked: true}) |> json_response(200))

    assert ids.() == ["pt-t1"]
    assert profile |> conn_for() |> put(path, %{marked: false}) |> json_response(200)
    assert ids.() == []

    assert profile
           |> conn_for()
           |> put("/api/me/marks/outro/x", %{marked: true})
           |> json_response(404)
  end

  test "o aluno não altera a própria integridade nem o diagnóstico" do
    profile = user_fixture(%{integrity_score: 40})

    body =
      profile
      |> conn_for()
      |> put("/api/me/profile", %{
        name: "Novo Nome",
        integrityScore: 100,
        diagnosticCompleted: true
      })
      |> json_response(200)

    assert %{"name" => "Novo Nome", "integrityScore" => 40, "diagnosticCompleted" => false} = body

    assert profile
           |> conn_for()
           |> put("/api/me/profile", %{area: "medicina"})
           |> json_response(422)
  end
end
