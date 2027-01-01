defmodule OneConc.Auth do
  @moduledoc "Valida o token emitido pelo Supabase Auth."
  import Ecto.Query
  alias OneConc.Auth.Jwks
  alias OneConc.{Repo, Students}

  @email_salt "entrada só com e-mail"
  @email_max_age 30 * 24 * 60 * 60

  defmodule User do
    @enforce_keys [:id, :email, :admin?]
    defstruct [:id, :email, :admin?]
  end

  @doc """
  Entrada sem prova de identidade: quem souber o e-mail entra. Só existe no ambiente local
  (veja `runtime.exs`) e nunca dá acesso de administrador, que continua exigindo o link.
  """
  def email_login(email) when is_binary(email) do
    email = email |> String.trim() |> String.downcase()

    if email_only?() and email != "" do
      query =
        from p in Students.Profile,
          where: fragment("lower(?)", p.email) == ^email,
          order_by: [desc: p.updated_at],
          limit: 1,
          select: p.user_id

      case Repo.one(query) do
        nil -> :not_registered
        id -> {:ok, id, Phoenix.Token.sign(OneConcWeb.Endpoint, @email_salt, id)}
      end
    else
      :not_registered
    end
  end

  def email_login(_email), do: :not_registered

  # Só no computador do dono: quem digita este e-mail entra como administrador. `runtime.exs`
  # recusa a entrada sem senha fora do banco local.
  defp local_admin?(email) do
    admin = Application.get_env(:one_conc, :email_login_admin)
    is_binary(admin) and is_binary(email) and normalize(admin) == normalize(email)
  end

  defp normalize(email), do: email |> String.trim() |> String.downcase()

  defp email_only?, do: Application.get_env(:one_conc, :email_only_login, false)

  def verify(token) do
    with true <- email_only?(),
         {:ok, id} <-
           Phoenix.Token.verify(OneConcWeb.Endpoint, @email_salt, token, max_age: @email_max_age),
         %Students.Profile{email: email} <- Repo.get(Students.Profile, id) do
      {:ok, %User{id: id, email: email || "", admin?: local_admin?(email)}}
    else
      _other -> verify_supabase(token)
    end
  end

  defp verify_supabase(token) do
    with {:ok, claims} <- verify_signature(token),
         :ok <- check_claims(claims),
         {:ok, id} <- Ecto.UUID.cast(claims["sub"]) do
      # `app_metadata` só pode ser alterado com a chave de serviço, nunca pelo aluno.
      admin? = get_in(claims, ["app_metadata", "role"]) == "admin"
      {:ok, %User{id: id, email: claims["email"] || "", admin?: admin?}}
    else
      _invalid -> {:error, :unauthorized}
    end
  end

  defp verify_signature(token) do
    case peek_header(token) do
      %{"alg" => "HS256"} ->
        case Application.get_env(:one_conc, :supabase_jwt_secret) do
          nil -> :error
          secret -> strict_verify(JOSE.JWK.from_oct(secret), "HS256", token)
        end

      %{"alg" => alg, "kid" => kid} when alg in ["ES256", "RS256"] ->
        with {:ok, key} <- Jwks.fetch_key(kid), do: strict_verify(key, alg, token)

      _other ->
        :error
    end
  end

  defp strict_verify(key, alg, token) do
    case JOSE.JWT.verify_strict(key, [alg], token) do
      {true, %JOSE.JWT{fields: claims}, _jws} -> {:ok, claims}
      _invalid -> :error
    end
  end

  defp peek_header(token) do
    with [header, _payload, _signature] <- String.split(token, "."),
         {:ok, json} <- Base.url_decode64(header, padding: false),
         {:ok, map} <- Jason.decode(json) do
      map
    else
      _invalid -> nil
    end
  end

  defp check_claims(%{"exp" => exp, "aud" => "authenticated", "iss" => iss})
       when is_number(exp) do
    expected = Application.fetch_env!(:one_conc, :supabase_url) <> "/auth/v1"
    if exp > System.system_time(:second) and iss == expected, do: :ok, else: :error
  end

  defp check_claims(_claims), do: :error
end
