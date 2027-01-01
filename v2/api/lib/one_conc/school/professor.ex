defmodule OneConc.School.Professor do
  @moduledoc """
  O Professor: mede o que o aluno já sabe, decide em que nível cada tópico começa e o que fazer
  depois de cada desafio. É código comum, sem IA: a decisão é imediata, não gasta cota e sempre
  pode ser explicada ao aluno. A IA só escreve a matéria (`Syllabus` e `Writer`).

    * 1, Fundamentos: ensina do zero;
    * 2, Aprofundamento: exceções, distinções e o porquê das regras;
    * 3, Nível de prova: casos difíceis, pegadinhas e questões resolvidas.
  """
  import Ecto.Query
  alias OneConc.Engine.Irt
  alias OneConc.Repo
  alias OneConc.School.Progress

  @names %{1 => "Fundamentos", 2 => "Aprofundamento", 3 => "Nível de prova"}
  @top 3

  # Com menos respostas que isto, a nota é sorte: começa pelos fundamentos.
  @min_answers 6
  # Só o desempenho recente conta: o aluno muda.
  @recent 40
  # Cortes da proficiência, medidos por simulação com dez perguntas: quem está no começo ou bem
  # avançado cai no nível certo em mais de 90% das vezes.
  @intermediate -0.4
  @advanced 0.8

  @steady_topics 2
  @failures 2

  def top, do: @top
  def name(level), do: Map.fetch!(@names, level)

  @doc "Nível do aluno em cada disciplina pedida, com o motivo."
  def levels(user_id, subject_ids) do
    answers = answers(user_id, subject_ids)

    lessons =
      from(p in Progress, where: p.user_id == ^user_id and p.subject_id in ^subject_ids)
      |> Repo.all()
      |> Enum.group_by(& &1.subject_id)

    Map.new(subject_ids, &{&1, assess(answers[&1] || [], lessons[&1] || [])})
  end

  def level(user_id, subject_id), do: levels(user_id, [subject_id])[subject_id]

  defp answers(user_id, subject_ids) do
    ranked =
      from t in "user_attempt_telemetry",
        where:
          t.user_id == type(^user_id, :binary_id) and t.subject_id in ^subject_ids and
            not is_nil(t.is_correct),
        select: %{
          subject_id: t.subject_id,
          difficulty_b: t.difficulty_b,
          discrimination_a: t.discrimination_a,
          guessing_c: t.guessing_c,
          is_correct: t.is_correct,
          position:
            over(row_number(), partition_by: t.subject_id, order_by: [desc: t.attempted_at_ms])
        }

    from(t in subquery(ranked), where: t.position <= @recent)
    |> Repo.all()
    |> Enum.group_by(& &1.subject_id)
  end

  defp assess(answers, lessons) do
    total = length(answers)
    right = Enum.count(answers, & &1.is_correct)
    measured? = total >= @min_answers
    measured = if measured?, do: of_theta(Irt.estimate(answers).theta), else: 1

    passed = Enum.filter(lessons, &(&1.status != "em_andamento"))

    # Dois tópicos vencidos em um nível provam mais que as questões; o contrário também vale.
    proven =
      Enum.find(@top..1//-1, 1, fn level ->
        Enum.count(passed, &(&1.level >= level)) >= @steady_topics
      end)

    stuck =
      lessons
      |> Enum.filter(&(&1.status == "em_andamento" and &1.tries >= @failures))
      |> Enum.map(& &1.level)
      |> Enum.min(fn -> nil end)

    level = max(measured, proven)

    {level, reason} =
      cond do
        stuck && stuck <= level && stuck > 1 ->
          {stuck - 1,
           "O desafio de #{name(stuck)} ainda está difícil, então reforço a base antes."}

        proven > measured ->
          {level, "Você concluiu #{name(proven)} em mais de um capítulo."}

        measured? ->
          {level, "Você acertou #{right} das últimas #{total} questões desta matéria."}

        true ->
          {level, "Ainda não medi esta matéria, por isso começo pelos fundamentos."}
      end

    %{level: level, name: name(level), measured: measured? or proven > 1, reason: reason}
  end

  def of_theta(theta) when theta < @intermediate, do: 1
  def of_theta(theta) when theta < @advanced, do: 2
  def of_theta(_theta), do: 3

  @doc """
  Situação de um tópico, a partir do progresso em cada nível. `entry` é o nível em que o aluno
  começa e `wanted`, quantos níveis cabem no tempo dele.
  """
  def topic(rows, entry, wanted, now) do
    best = rows |> Enum.reject(&(&1.status == "em_andamento")) |> max_level()
    done = if best, do: best.level, else: 0

    goal =
      cond do
        wanted > 1 -> @top
        done > 0 -> done
        true -> entry
      end

    # Um nível abaixo do já vencido não prende o aluno.
    open =
      rows
      |> Enum.filter(&(&1.status == "em_andamento" and &1.level > done))
      |> Enum.max_by(& &1.updated_at, DateTime, fn -> nil end)

    {status, level} =
      cond do
        best && best.review_at && DateTime.compare(best.review_at, now) != :gt ->
          {"revisar", best.level}

        best && best.level >= goal ->
          {best.status, best.level}

        open ->
          {"em_andamento", open.level}

        best ->
          {"avancar", best.level + 1}

        true ->
          {"nova", entry}
      end

    %{
      status: status,
      level: level,
      passed: for(r <- rows, r.status != "em_andamento", do: r.level) |> Enum.sort(),
      score: best && best.best_score,
      review_at: best && best.review_at
    }
  end

  defp max_level(rows), do: Enum.max_by(rows, & &1.level, fn -> nil end)

  @doc "O que fazer depois do desafio. `pages` são as páginas ligadas às tarefas erradas."
  def advise(%{passed: true, level: level}) when level < @top,
    do: %{
      action: "avancar",
      level: level + 1,
      pages: [],
      text: "Você está pronto para subir de nível: #{name(level + 1)}."
    }

  def advise(%{passed: true}),
    do: %{
      action: "concluir",
      level: @top,
      pages: [],
      text: "Você chegou ao nível de prova neste assunto. Agora é manter com as revisões."
    }

  def advise(%{mode: "ja_sei", level: level}),
    do: %{
      action: "estudar",
      level: level,
      pages: [],
      text: "Vale a pena estudar este capítulo página por página."
    }

  def advise(%{level: level, tries: tries, passed_levels: passed})
      when level > 1 and tries >= @failures do
    if (level - 1) in passed,
      do: review([], level),
      else: %{
        action: "voltar",
        level: level - 1,
        pages: [],
        text: "Vamos firmar a base primeiro. #{name(level - 1)} explica o que está faltando."
      }
  end

  def advise(%{level: level, pages: pages}), do: review(pages, level)

  defp review(pages, level) do
    text =
      case pages do
        [] ->
          "Releia o capítulo com calma e tente o desafio de novo."

        [page] ->
          "O que faltou está na página #{page}. Releia e tente de novo."

        pages ->
          "O que faltou está nas páginas #{Enum.join(pages, ", ")}. Releia e tente de novo."
      end

    %{action: "rever", level: level, pages: pages, text: text}
  end
end
