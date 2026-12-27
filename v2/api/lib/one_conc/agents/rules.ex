defmodule OneConc.Agents.Rules do
  @moduledoc """
  Regras de cada agente, montadas do edital e do jeito da banca.

  Elas entram no pedido à IA, mas quem garante o cumprimento é `violations/2`, em código:
  questão fora da regra é descartada, por melhor que pareça.
  """
  import Ecto.Query
  alias OneConc.Exams.Question
  alias OneConc.Repo

  # Amostra mínima de questões reais para medir o tamanho dos enunciados da banca.
  @min_sample 20
  # Acima disto, a questão é praticamente cópia de outra.
  @max_overlap 0.7

  @boards %{
    "CEBRASPE" => %{
      "style" => [
        "Cada item é uma afirmação para julgar Certo ou Errado, sem alternativas.",
        "Nos itens errados, altere um único detalhe decisivo: competência, prazo, exceção ou alcance.",
        "Use situações hipotéticas curtas quando o tópico permitir.",
        "Não entregue o gabarito com palavras absolutas como \"sempre\" e \"nunca\"."
      ],
      "words" => [12, 140]
    },
    "FGV" => %{
      "style" => [
        "Comece por um caso concreto com personagens e peça a solução correta.",
        "As alternativas devem ter tamanho parecido e justificativas plausíveis.",
        "Cobre interpretação e aplicação, não só memorização."
      ],
      "words" => [20, 260]
    },
    "FCC" => %{
      "style" => [
        "Priorize a literalidade da lei e a definição técnica.",
        "Faça enunciados objetivos, com alternativas que trocam termos da própria norma."
      ],
      "words" => [12, 180]
    },
    "VUNESP" => %{
      "style" => [
        "Faça enunciados diretos e claros, com uma pergunta por questão.",
        "Baseie-se no texto da lei e em situações comuns do cargo."
      ],
      "words" => [12, 180]
    },
    "CESGRANRIO" => %{
      "style" => [
        "Use uma situação prática do trabalho no órgão e pergunte a conduta ou o conceito correto.",
        "As alternativas devem ser curtas e diretas."
      ],
      "words" => [15, 200]
    }
  }

  @doc "Monta as regras de um concurso (`OneConc.Exams.Contests`)."
  def build(contest) do
    profile = Map.fetch!(@boards, contest.board)

    %{
      "board" => contest.board,
      "organ" => contest.organ,
      "role" => contest.role,
      "format" => contest.question_format,
      "style" => style(contest, profile["style"]),
      "words" => measured_words(contest) || profile["words"],
      "subjects" =>
        for subject <- Enum.sort_by(contest.subjects, &{-&1.weight_percent, &1.id}) do
          %{
            "id" => subject.id,
            "name" => subject.name,
            "weight" => Float.round(subject.weight_percent / 1, 1),
            "topics" => subject.syllabus_topics
          }
        end
    }
  end

  # Há editais de bancas de Certo/Errado com múltipla escolha: vale o formato do edital.
  defp style(%{board: "CEBRASPE", question_format: "multiple_choice" <> _}, _style),
    do: [
      "Use situações hipotéticas curtas e alternativas que diferem em um detalhe decisivo.",
      "Não entregue o gabarito com palavras absolutas como \"sempre\" e \"nunca\"."
    ]

  defp style(_contest, style), do: style

  # Com provas antigas suficientes, o tamanho vem do que a banca realmente faz.
  defp measured_words(contest) do
    counts =
      Repo.all(
        from q in real(contest.board),
          where: q.question_format == ^contest.question_format,
          select: fragment("array_length(regexp_split_to_array(trim(?), '\\s+'), 1)", q.statement)
      )
      |> Enum.sort()

    if length(counts) >= @min_sample do
      at = fn share -> Enum.at(counts, floor(share * (length(counts) - 1))) end
      # Arredondar evita criar uma versão nova das regras a cada questão importada.
      [max(8, floor(at.(0.05) / 10) * 10), ceil(at.(0.95) / 10) * 10 + 20]
    end
  end

  def real(board) do
    from q in Question,
      where:
        q.origin == "prova_real" and q.review_status == "aprovada" and
          fragment("upper(?) like ? || '%'", q.board, ^board)
  end

  @doc "Tópicos do edital para uma disciplina; `nil` se ela não está no edital."
  def topics(rules, subject_id) do
    with %{"topics" => topics} <- Enum.find(rules["subjects"], &(&1["id"] == subject_id)),
         do: topics
  end

  @doc "Texto das regras para o pedido à IA, com questões reais como referência de estilo."
  def prompt(rules, subject_id) do
    [min, max] = rules["words"]

    """
    VOCÊ É O ELABORADOR EXCLUSIVO DESTE CONCURSO. Siga à risca:
    - Concurso: #{rules["organ"]}, cargo #{rules["role"]}. Banca: #{rules["board"]}.
    - Cobre somente os tópicos do edital listados acima, no contexto deste cargo.
    - O enunciado deve ter entre #{min} e #{max} palavras.
    - Não use "todas as anteriores", "nenhuma das anteriores" nem equivalentes.
    #{Enum.map_join(rules["style"], "\n", &"- #{&1}")}
    #{examples(rules, subject_id)}
    """
  end

  defp examples(rules, subject_id) do
    case Repo.all(
           from q in real(rules["board"]),
             where: q.subject_id == ^subject_id and q.question_format == ^rules["format"],
             order_by: [desc: q.exam_year, asc: fragment("random()")],
             limit: 3,
             select: q.statement
         ) do
      [] ->
        ""

      statements ->
        "- Imite o estilo destas questões reais, sem copiar o conteúdo:\n" <>
          Enum.map_join(statements, "\n", &"  * #{String.slice(&1, 0, 500)}")
    end
  end

  @doc "Regras descumpridas por uma questão já validada na estrutura. Lista vazia = aprovada."
  def violations(question, rules, existing \\ []) do
    [min, max] = rules["words"]
    words = question.statement |> String.split() |> length()
    texts = Enum.map(question.options, & &1["text"])

    [
      {question.question_format != rules["format"], "formato diferente do edital"},
      {question.topic_tag not in List.wrap(topics(rules, question.subject_id)),
       "tópico fora do edital"},
      {words < min or words > max, "enunciado fora do tamanho da banca"},
      {Enum.any?(
         texts,
         &(&1 =~ ~r/(todas|nenhuma) (as|das) (alternativas|anteriores|opções|demais)/iu)
       ), "alternativa genérica"},
      {Enum.any?(existing, &(overlap(&1, question.statement) > @max_overlap)),
       "quase igual a uma questão existente"}
    ]
    |> Enum.filter(&elem(&1, 0))
    |> Enum.map(&elem(&1, 1))
  end

  @doc "Parte das palavras em comum entre dois textos, de 0 a 1."
  def overlap(a, b) do
    {a, b} = {words(a), words(b)}
    union = MapSet.size(MapSet.union(a, b))
    if union == 0, do: 0.0, else: MapSet.size(MapSet.intersection(a, b)) / union
  end

  defp words(text),
    do: text |> String.downcase() |> String.split(~r/[^\p{L}\d]+/u, trim: true) |> MapSet.new()
end
