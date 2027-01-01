defmodule OneConc.School.Syllabus do
  @moduledoc """
  O plano de ensino de um tópico: o que cada página dos três níveis precisa ensinar. É escrito
  uma vez, antes do primeiro capítulo, para os níveis se completarem sem buraco nem repetição.

  O acervo não entra aqui de propósito: com trechos de lei à vista, o plano de "Redes TCP/IP"
  virava um curso de Marco Civil. As fontes oficiais entram na escrita de cada página.
  """
  use OneConc.Schema
  alias OneConc.{AI, Repo}
  alias OneConc.School.{Accents, Lesson, Professor}

  schema "course_plans" do
    field :subject_id, :string
    field :topic, :string
    field :levels, :map
    field :source_model, :string
    timestamps(updated_at: false)
  end

  @pages 6
  @min_pages 5

  @doc "Devolve `{:ok, plano}`, com `levels` no formato `%{\"1\" => %{\"goal\", \"pages\"}}`."
  def fetch(subject, topic, purpose) do
    case Repo.get_by(__MODULE__, subject_id: subject.id, topic: topic) do
      nil ->
        models = Application.fetch_env!(:one_conc, :ai_models)

        # Plano incompleto ou sem acentos: a segunda tentativa começa pelo último modelo.
        with {:error, :invalid_ai_response} <- write(subject, topic, purpose, models),
             do: write(subject, topic, purpose, Enum.reverse(models))

      plan ->
        {:ok, plan}
    end
  end

  defp write(subject, topic, purpose, models) do
    with {:ok, raw, model} <-
           AI.json([%{text: prompt(subject, topic)}],
             temperature: 0.3,
             schema: schema(),
             thinking: "high",
             timeout: 90_000,
             patience: 2,
             purpose: purpose,
             models: models
           ),
         {:ok, levels} <- raw |> Accents.restore(purpose) |> parse() do
      # Dois capítulos do mesmo tópico escritos ao mesmo tempo ficam com o mesmo plano.
      Repo.insert!(
        %__MODULE__{subject_id: subject.id, topic: topic, levels: levels, source_model: model},
        on_conflict: :nothing,
        conflict_target: [:subject_id, :topic]
      )

      {:ok, Repo.get_by!(__MODULE__, subject_id: subject.id, topic: topic)}
    end
  end

  defp parse(%{"levels" => levels} = raw) when is_list(levels) do
    parsed =
      for {%{"goal" => goal, "pages" => pages}, n} <- Enum.with_index(levels, 1),
          is_binary(goal) and is_list(pages) do
        pages =
          for %{"title" => title, "points" => points} <- pages,
              is_binary(title) and is_list(points),
              points = Enum.filter(points, &(is_binary(&1) and String.trim(&1) != "")),
              points != [],
              do: %{"title" => String.trim(title), "points" => Enum.map(points, &String.trim/1)}

        {to_string(n), %{"goal" => String.trim(goal), "pages" => Enum.take(pages, @pages)}}
      end

    if length(parsed) == Professor.top() and
         Enum.all?(parsed, fn {_n, level} -> length(level["pages"]) >= @min_pages end) and
         not Lesson.unaccented?(Jason.encode!(levels)),
       # Tópico técnico não busca o acervo, que é de leis.
       do: {:ok, parsed |> Map.new() |> Map.put("law", raw["law"] != false)},
       else: {:error, :invalid_ai_response}
  end

  defp parse(_raw), do: {:error, :invalid_ai_response}

  defp schema do
    page = %{title: :string, points: {:list, :string}}
    AI.schema(%{law: :boolean, levels: {:list, %{goal: :string, pages: {:list, page}}}})
  end

  defp prompt(subject, topic) do
    """
    Você é professor universitário e coordena um curso preparatório para concursos públicos no
    Brasil. Monte o PLANO DE ENSINO do tópico "#{topic}", da disciplina "#{subject.name}".

    O tópico é estudado em exatamente 3 níveis ("levels", nesta ordem), cada um com exatamente
    #{@pages} páginas ("pages"):
    1. FUNDAMENTOS: para quem nunca viu o assunto. Conceitos, vocabulário, regra geral e como as
       partes se ligam.
    2. APROFUNDAMENTO: para quem já domina os fundamentos. Classificações, requisitos, exceções,
       diferenças entre institutos parecidos, razão de ser das regras, posições da doutrina e da
       jurisprudência consolidada (ou, em exatas e TI, demonstrações, métodos e casos-limite).
    3. NÍVEL DE PROVA: o que separa o aprovado dos demais. Casos que combinam vários pontos,
       pegadinhas recorrentes e detalhes literais cobrados. Toda página ensina matéria: nada de
       página sobre gestão do tempo ou técnica de chute.

    Antes de montar, liste para si tudo o que os editais e as provas cobram deste tópico e
    distribua entre as páginas. O nome do tópico pode juntar assuntos ("Inquérito e Provas"):
    todos precisam de espaço nos 3 níveis.

    REGRAS
    - Juntos, os 3 níveis cobrem TUDO o que as provas costumam cobrar deste tópico.
    - Nenhuma página repete outra, nem de outro nível: o nível 2 parte do que o 1 já ensinou.
    - "title": a ideia da página, até 10 palavras. "points": 3 a 5 pontos concretos que ela precisa
      ensinar, com os nomes técnicos. "Explicar os conceitos" não é ponto; "diferença entre dolo
      eventual e culpa consciente" é.
    - "law": true se o tópico se ensina com base em lei; false se é técnico (TI, exatas, português).
    - "goal": o que o aluno saberá fazer ao fim do nível, em uma frase.
    - Ensine o tópico em si. Tópico técnico (TI, exatas, português) pede conteúdo técnico, e não a
      legislação sobre o tema. Tópico jurídico pede doutrina, lei e jurisprudência atuais, e não um
      artigo de lei por página; deixe de fora regra revogada ou não recepcionada, salvo como
      pegadinha.
    - Não saia do tópico. Não invente lei, artigo, prazo, súmula ou decisão: na dúvida, descreva
      o ponto sem citar número.
    - Português do Brasil, com todos os acentos. Texto simples, sem Markdown.
    """
  end
end
