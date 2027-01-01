defmodule OneConcWeb.Json do
  @moduledoc "Formato das respostas (camelCase) e tradução única dos erros para o aluno."
  import Phoenix.Controller, only: [json: 2]
  import Plug.Conn, only: [put_status: 2]

  @errors %{
    unauthorized: {401, "Sua sessão expirou. Entre novamente."},
    forbidden: {403, "Você não tem permissão para esta ação."},
    not_found: {404, "Não encontramos o que você pediu."},
    invalid_state: {409, "Esta prova não está mais nesse estágio. Atualize a página."},
    exam_in_progress: {409, "O Tutor fica pausado enquanto há uma prova em andamento."},
    tutor_disabled: {503, "O Tutor está desligado por enquanto. Uma versão nova está a caminho."},
    lesson_unavailable:
      {503, "Não foi possível preparar esta aula agora. Tente de novo em alguns minutos."},
    placement_unavailable:
      {409, "Ainda não há perguntas suficientes para o nivelamento desta matéria."},
    invalid_pdf: {422, "Envie a prova e o gabarito em PDF, com até 5,5 MB no total."},
    invalid_link: {422, "Use um link https de PDF em um site oficial de banca ou órgão público."},
    download_failed:
      {502, "Não consegui baixar o PDF desse link. Baixe no seu computador e envie o arquivo."},
    rights_required: {422, "Confirme que você pode usar esta prova antes de enviar."},
    duplicate_exam: {409, "Esta prova já foi enviada."},
    already_reviewed: {409, "Este item já foi revisado."},
    time_is_up: {409, "O tempo da prova acabou."},
    invalid_classroom: {422, "A sala aceita de 0 a 10 alunos simulados."},
    invalid_answer: {422, "Resposta inválida para esta questão."},
    invalid_content: {422, "Preencha todos os campos obrigatórios antes de aprovar."},
    subject_required: {422, "Escolha a disciplina antes de aprovar esta questão."},
    invalid_image: {422, "Envie uma foto JPG, PNG, WEBP ou HEIC de até 5 MB."},
    essay_too_short: {422, "Escreva pelo menos 200 caracteres antes de enviar para correção."},
    empty_message: {422, "Escreva sua pergunta."},
    quota_exceeded:
      {429, "Você atingiu o limite de uso da IA por hoje. Ele é renovado diariamente."},
    invalid_ai_response: {502, "A IA devolveu uma resposta inválida. Tente novamente."},
    ai_unavailable: {503, "A IA está indisponível agora. Tente novamente em instantes."},
    ai_not_configured: {503, "A IA ainda não foi configurada neste ambiente."},
    ai_rejected:
      {503, "A IA recusou a solicitação. Nossa equipe precisa verificar a configuração."}
  }

  def ok(conn, data), do: json(conn, camelize(data))

  def error(conn, %Ecto.Changeset{} = changeset) do
    fields =
      Ecto.Changeset.traverse_errors(changeset, fn {message, _opts} -> message end)

    conn
    |> put_status(422)
    |> json(%{
      error: %{
        code: "invalid_data",
        message: "Confira os dados informados.",
        fields: camelize(fields)
      }
    })
  end

  def error(conn, reason) do
    {status, message} = Map.fetch!(@errors, reason)
    conn |> put_status(status) |> json(%{error: %{code: reason, message: message}})
  end

  @doc "Converte só chaves do código (átomos); textos vindos de JSON ficam como estão."
  def camelize(%DateTime{} = value), do: value
  def camelize(%Date{} = value), do: value
  def camelize(map) when is_map(map), do: Map.new(map, fn {k, v} -> {key(k), camelize(v)} end)
  def camelize(list) when is_list(list), do: Enum.map(list, &camelize/1)
  def camelize(value), do: value

  defp key(key) when is_atom(key) do
    [first | rest] = key |> Atom.to_string() |> String.split("_")
    Enum.join([first | Enum.map(rest, &String.capitalize/1)])
  end

  defp key(key), do: key
end

defmodule OneConcWeb.ErrorJSON do
  @moduledoc "Erros não tratados: nunca expõem detalhes internos."
  def render("404.json", _),
    do: %{error: %{code: "not_found", message: "Endereço não encontrado."}}

  def render("413.json", _),
    do: %{error: %{code: "too_large", message: "O arquivo enviado é grande demais."}}

  def render("400.json", _), do: %{error: %{code: "bad_request", message: "Requisição inválida."}}

  def render(_template, _),
    do: %{error: %{code: "internal", message: "Algo deu errado do nosso lado. Tente novamente."}}
end

defmodule OneConcWeb.Controller do
  @moduledoc "Base dos controllers."
  defmacro __using__(_opts) do
    quote do
      use Phoenix.Controller, formats: [:json]
      alias OneConcWeb.Json
      action_fallback OneConcWeb.FallbackController
    end
  end
end

defmodule OneConcWeb.FallbackController do
  @moduledoc false
  use Phoenix.Controller, formats: [:json]
  def call(conn, {:error, reason}), do: OneConcWeb.Json.error(conn, reason)
end
