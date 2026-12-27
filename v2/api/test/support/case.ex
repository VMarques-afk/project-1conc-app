defmodule OneConc.Case do
  @moduledoc "Base dos testes com banco, usuários e IA simulada."
  use ExUnit.CaseTemplate
  import Plug.Conn
  import Phoenix.ConnTest
  alias OneConc.{Repo, Students}

  using do
    quote do
      import OneConc.Case
      import Plug.Conn
      import Phoenix.ConnTest
      import Ecto.Query
      alias OneConc.Repo
      @endpoint OneConcWeb.Endpoint
    end
  end

  setup tags do
    pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Repo, shared: not tags[:async])
    on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)
    Req.Test.set_req_test_to_shared()
    stub_ai(fn _request -> flunk("Chamada de IA inesperada") end)
    :ok
  end

  def token(user_id, overrides \\ %{}) do
    claims =
      Map.merge(
        %{
          "sub" => user_id,
          "email" => "aluno@exemplo.com",
          "aud" => "authenticated",
          "iss" => Application.fetch_env!(:one_conc, :supabase_url) <> "/auth/v1",
          "exp" => System.system_time(:second) + 3600
        },
        overrides
      )

    key = JOSE.JWK.from_oct(Application.fetch_env!(:one_conc, :supabase_jwt_secret))
    {_, token} = key |> JOSE.JWT.sign(%{"alg" => "HS256"}, claims) |> JOSE.JWS.compact()
    token
  end

  def user_fixture(attrs \\ %{}) do
    id = Ecto.UUID.generate()

    Repo.query!("insert into auth.users (id, email) values ($1, $2)", [
      Ecto.UUID.dump!(id),
      "aluno@exemplo.com"
    ])

    profile = Students.get_or_create(%{id: id, email: "aluno@exemplo.com"})
    profile |> Ecto.Changeset.change(attrs) |> Repo.update!()
  end

  def conn_for(profile, claims \\ %{}) do
    build_conn()
    |> put_req_header("authorization", "Bearer " <> token(profile.user_id, claims))
    |> put_req_header("content-type", "application/json")
  end

  def admin_conn(profile), do: conn_for(profile, %{"app_metadata" => %{"role" => "admin"}})

  @doc "Preenche o banco com questões aprovadas de todas as disciplinas. Gabarito: sempre \"C\"."
  def seed_questions(area, board, per_subject) do
    blueprint = OneConc.Catalog.Blueprints.for_area(area, board)
    format = OneConc.Catalog.Blueprints.question_format(board)

    options =
      if format == "true_false_penalty",
        do: [%{"id" => "C", "text" => "Certo"}, %{"id" => "E", "text" => "Errado"}],
        else: for(id <- ~w(A B C D E), do: %{"id" => id, "text" => "Alternativa #{id}"})

    for subject <- blueprint.subjects, n <- 1..per_subject do
      %{
        board: board,
        organ: "Órgão",
        exam_year: 2025,
        subject_tag: subject.name,
        topic_tag: hd(subject.syllabus_topics),
        question_format: format,
        statement: "Questão #{n} de #{area} sobre #{subject.name}, com enunciado completo.",
        options: options,
        correct_option_ids: ["C"],
        official_commentary: "COMENTARIO-SECRETO",
        origin: "prova_real",
        review_status: "aprovada",
        area: area,
        subject_id: subject.id
      }
      |> OneConc.Exams.Question.changeset()
      |> Repo.insert!()
    end
  end

  @doc """
  Simula o Gemini: a função recebe o texto do prompt e devolve o conteúdo da resposta.
  Pedidos de vetor falham de propósito, para exercitar a busca só textual.
  """
  def stub_ai(fun) do
    Req.Test.stub(OneConc.HTTP, fn conn ->
      if String.ends_with?(conn.request_path, ":embedContent") do
        send_resp(conn, 503, "")
      else
        {:ok, body, conn} = read_body(conn)

        prompt =
          body
          |> Jason.decode!()
          |> get_in(["contents", Access.at(0), "parts", Access.at(0), "text"])

        case fun.(prompt) do
          {:status, status} -> send_resp(conn, status, "")
          answer -> Req.Test.json(conn, gemini(answer))
        end
      end
    end)
  end

  def gemini(answer) do
    text = if is_binary(answer), do: answer, else: Jason.encode!(answer)
    %{candidates: [%{content: %{parts: [%{text: text}]}}]}
  end
end
