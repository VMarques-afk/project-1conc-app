defmodule OneConc.Study.Plan do
  @moduledoc """
  Ritmo e agenda de estudo conforme o tempo até a prova.

  Perto da prova: poucas disciplinas de maior retorno, muita questão e revisão.
  Longe da prova: o edital inteiro, com mais teoria e tempo para corrigir.
  """
  alias OneConc.Exams.Assembly

  @final %{
    id: "reta_final",
    label: "Reta final",
    intensity: 4,
    focus: true,
    summary: "Foco no que mais pontua: questões, revisão e simulados frequentes.",
    mix: %{theory: 10, questions: 50, review: 40},
    blocks_per_day: 3,
    exam_every_days: 3,
    tips: [
      "Não comece assunto novo de baixo peso: garanta os pontos que já estão perto.",
      "Refaça os erros antes de fazer questões novas.",
      "Faça simulados no mesmo horário da prova.",
      "Na véspera, revise só os cards e durma bem."
    ]
  }
  @intensive %{
    id: "intensivo",
    label: "Intensivo",
    intensity: 3,
    focus: false,
    summary: "Edital inteiro em ritmo forte, com muita prática.",
    mix: %{theory: 25, questions: 45, review: 30},
    blocks_per_day: 3,
    exam_every_days: 7,
    tips: [
      "Leia a teoria já com questões do mesmo tópico em seguida.",
      "Um simulado por semana mostra onde ajustar o plano.",
      "Comece o dia pelos cards vencidos."
    ]
  }
  @steady %{
    id: "ritmo_constante",
    label: "Ritmo constante",
    intensity: 2,
    focus: false,
    summary: "Equilíbrio entre aprender, praticar e corrigir.",
    mix: %{theory: 40, questions: 35, review: 25},
    blocks_per_day: 2,
    exam_every_days: 14,
    tips: [
      "Explique o tópico com suas palavras antes de virar o card.",
      "Alterne disciplinas no mesmo dia: ajuda a diferenciar os conceitos.",
      "Anote por que errou, não só a resposta certa."
    ]
  }
  @deep %{
    id: "base_detalhada",
    label: "Base detalhada",
    intensity: 1,
    focus: false,
    summary: "Tempo para entender a fundo, errar cedo e aprimorar.",
    mix: %{theory: 55, questions: 25, review: 20},
    blocks_per_day: 2,
    exam_every_days: 21,
    tips: [
      "Priorize entender: a velocidade vem depois.",
      "Estude um pouco todo dia em vez de muito em um dia só.",
      "Revise em intervalos crescentes; os cards já fazem essa conta."
    ]
  }

  # Ordem dos dias que afasta as repetições da mesma disciplina.
  @spread [0, 3, 6, 2, 5, 1, 4]

  def phase(days_left) when is_integer(days_left) and days_left in 0..15, do: @final
  def phase(days_left) when is_integer(days_left) and days_left in 16..60, do: @intensive
  def phase(days_left) when is_integer(days_left) and days_left > 150, do: @deep
  def phase(_without_date_or_medium), do: @steady

  @doc "Quando nem o plano mínimo cabe no tempo, qualquer fase corta o que rende menos pontos."
  def phase(days_left, tight?) do
    phase = phase(days_left)
    %{phase | focus: phase.focus or tight?}
  end

  @doc """
  Agenda de segunda a domingo. Cada disciplina traz `weight_percent`, `mastery` (0 a 1, ou
  `nil` se ainda não medida), `cards`, `syllabus_topics` e `weak_topics`, os tópicos com
  erros em provas ou cards.
  """
  def week(subjects, phase, daily_minutes, monday) do
    minutes = div(daily_minutes, phase.blocks_per_day)
    week_number = monday |> Date.to_gregorian_days() |> div(7)

    blocks =
      subjects
      |> Enum.map(&Map.put(&1, :weight_percent, score(&1)))
      |> focus(phase)
      |> slots(7 * phase.blocks_per_day)
      |> Enum.with_index()
      |> Enum.map(fn {{subject, turn, count}, index} ->
        position = week_number * count + turn
        {topic, weak?} = topic(subject, position)

        %{
          day: Enum.at(@spread, rem(index, 7)),
          subject_id: subject.id,
          subject_name: subject.name,
          topic: topic,
          weak: weak?,
          minutes: minutes
        }
      end)
      |> Enum.group_by(& &1.day)

    for day <- 0..6 do
      %{date: Date.add(monday, day), blocks: blocks |> Map.get(day, []) |> merge(phase.mix)}
    end
  end

  # Um bloco vai para o que o aluno errou e o seguinte avança pelo edital, para que os erros
  # não impeçam de ver o resto.
  defp topic(%{weak_topics: [_ | _] = weak} = subject, position) do
    turn = div(position, 2)

    if rem(position, 2) == 0,
      do: {at(weak, turn), true},
      else: {at(others(subject.syllabus_topics, weak), turn), false}
  end

  defp topic(subject, position), do: {at(subject.syllabus_topics, position), false}

  defp others(topics, weak), do: if(topics -- weak == [], do: topics, else: topics -- weak)
  defp at(list, position), do: Enum.at(list, rem(position, length(list)))

  @doc "Peso no edital corrigido pelo quanto ainda falta dominar."
  def score(subject), do: subject.weight_percent * (0.35 + 0.65 * (1 - known(subject)))

  # As provas são a medida principal. Os cards ajustam até 30%, a partir de 10 já vistos:
  # lembrar de um card é mais fácil do que acertar uma questão.
  defp known(%{mastery: mastery, cards: %{reviewed: reviewed, strength: strength}})
       when reviewed > 0 do
    share = 0.3 * min(1, reviewed / 10)
    (1 - share) * (mastery || 0.5) + share * strength
  end

  defp known(%{mastery: mastery}), do: mastery || 0.5

  # Na reta final ou sem tempo para o mínimo, só as disciplinas que somam 80% do retorno possível.
  defp focus(subjects, %{focus: true}) do
    sorted = Enum.sort_by(subjects, & &1.weight_percent, :desc)
    goal = 0.8 * (sorted |> Enum.map(& &1.weight_percent) |> Enum.sum())

    {kept, _sum} =
      Enum.reduce_while(sorted, {[], 0}, fn subject, {kept, sum} ->
        if sum >= goal,
          do: {:halt, {kept, sum}},
          else: {:cont, {[subject | kept], sum + subject.weight_percent}}
      end)

    Enum.reverse(kept)
  end

  defp focus(subjects, _phase), do: subjects

  # Os blocos seguem o peso. Quem ficaria sem nenhum recebe um, cedido por quem tem mais.
  defp slots(subjects, total) do
    subjects = subjects |> Enum.sort_by(& &1.weight_percent, :desc) |> Enum.take(total)
    counts = subjects |> Assembly.allocate(total) |> Map.new(fn {s, count} -> {s.id, count} end)

    counts =
      for %{id: id} <- subjects, not is_map_key(counts, id), reduce: counts do
        acc ->
          {richest, count} = Enum.max_by(acc, &elem(&1, 1))
          acc |> Map.put(richest, count - 1) |> Map.put(id, 1)
      end

    Enum.flat_map(subjects, fn subject ->
      count = counts[subject.id]
      for turn <- 0..(count - 1), do: {subject, turn, count}
    end)
  end

  # Dois blocos da mesma disciplina no dia viram um só, mais longo.
  defp merge(blocks, mix) do
    blocks
    |> Enum.reduce([], fn block, merged ->
      case Enum.split_with(merged, &(&1.subject_id == block.subject_id)) do
        {[same], others} -> [%{same | minutes: same.minutes + block.minutes} | others]
        {[], _} -> [block | merged]
      end
    end)
    |> Enum.sort_by(& &1.minutes, :desc)
    |> Enum.map(fn block ->
      theory = round(block.minutes * mix.theory / 100)
      review = round(block.minutes * mix.review / 100)

      block
      |> Map.delete(:day)
      |> Map.put(:steps, %{
        theory: theory,
        questions: block.minutes - theory - review,
        review: review
      })
    end)
  end
end
