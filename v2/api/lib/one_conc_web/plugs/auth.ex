defmodule OneConcWeb.Plugs.Authenticate do
  @moduledoc "Exige um token válido do Supabase e carrega o perfil do aluno."
  import Plug.Conn
  alias OneConc.{Auth, Students}

  def init(opts), do: opts

  def call(conn, _opts) do
    with ["Bearer " <> token] <- get_req_header(conn, "authorization"),
         {:ok, user} <- Auth.verify(token) do
      conn |> assign(:user, user) |> assign(:profile, Students.get_or_create(user))
    else
      _invalid -> conn |> OneConcWeb.Json.error(:unauthorized) |> halt()
    end
  end
end

defmodule OneConcWeb.Plugs.RequireAdmin do
  @moduledoc "Restringe a rota a administradores."
  import Plug.Conn

  def init(opts), do: opts
  def call(%{assigns: %{user: %{admin?: true}}} = conn, _opts), do: conn
  def call(conn, _opts), do: conn |> OneConcWeb.Json.error(:forbidden) |> halt()
end

defmodule OneConcWeb.Plugs.SecurityHeaders do
  @moduledoc "Respostas são pessoais: nunca devem ficar em cache compartilhado."
  import Plug.Conn

  def init(opts), do: opts

  def call(conn, _opts) do
    merge_resp_headers(conn, [
      {"cache-control", "no-store"},
      {"x-content-type-options", "nosniff"},
      {"strict-transport-security", "max-age=31536000"}
    ])
  end
end
