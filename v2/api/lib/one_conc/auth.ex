defmodule OneConc.Auth do
  @moduledoc "Valida o token emitido pelo Supabase Auth."
  alias OneConc.Auth.Jwks

  defmodule User do
    @enforce_keys [:id, :email, :admin?]
    defstruct [:id, :email, :admin?]
  end

  def verify(token) do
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
