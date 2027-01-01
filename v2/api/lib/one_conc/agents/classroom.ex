defmodule OneConc.Agents.Classroom do
  @moduledoc """
  Sala de demonstração: até dez alunos simulados estudando ao mesmo tempo o que já está no banco,
  para o administrador ver a plataforma em uso e descobrir onde falta material.

  Tudo fica na memória. Eles não têm conta, não gravam respostas, não pedem nada à IA e os acertos
  são sorteados, então não mudam nenhuma estatística. A sala começa vazia e se encerra sozinha.
  """
  use GenServer
  import Ecto.Query
  alias OneConc.Agents.{Agent, VirtualStudent}
  alias OneConc.Exams.{Contests, Question}
  alias OneConc.{Repo, School}
  alias OneConc.School.Lesson
  alias OneConc.Study.Cards.Card

  @max 10
  @minutes 60
  @tick_ms 2_500
  # Nem todos avançam em todo passo, como numa sala de verdade.
  @pace 0.6
  @profiles [{"Iniciante", 0.5}, {"Intermediário", 0.7}, {"Avançado", 0.9}]
  @questions 5
  @cards 5

  def max, do: @max

  def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  @doc "Coloca `count` alunos na sala, no lugar dos anteriores. Zero encerra."
  def open(count) when count in 0..@max do
    students = enroll(count)
    GenServer.call(__MODULE__, {:open, students})
  end

  def open(_count), do: {:error, :invalid_classroom}

  def snapshot, do: GenServer.call(__MODULE__, :snapshot)

  @doc "Um aluno por concurso, repetindo os concursos se faltarem."
  def enroll(0), do: []

  def enroll(count) do
    rooms =
      for contest <- Contests.list(nil), [_ | _] = topics <- [VirtualStudent.topics(contest)] do
        names = Map.new(contest.subjects, &{&1.id, &1.name})
        {contest, for({id, topic} <- topics, do: {id, names[id], topic})}
      end

    for {{contest, topics}, n} <- rooms |> Stream.cycle() |> take(rooms, count) do
      {level, hit} = Enum.at(@profiles, rem(n - 1, length(@profiles)))

      %{
        id: n,
        name: "Aluno simulado #{n}",
        contest: contest.organ,
        slug: String.replace_prefix(contest.id, "concurso-", ""),
        level: level,
        hit: hit,
        # Cada um entra num ponto do plano, para não abrirem todos o mesmo capítulo.
        topics: rotate(topics, (n - 1) * 3),
        steps: [],
        subject: nil,
        topic: nil,
        doing: "Entrando na sala",
        last: nil,
        right: 0,
        wrong: 0,
        chapters: 0,
        questions: 0,
        cards: 0,
        missing: 0
      }
    end
  end

  defp take(_stream, [], _count), do: []
  defp take(stream, _rooms, count), do: stream |> Enum.take(count) |> Enum.with_index(1)

  defp rotate(list, by) do
    {head, tail} = Enum.split(list, rem(by, length(list)))
    tail ++ head
  end

  @doc "O próximo passo do aluno; `roll` (de 0 a 1) decide se ele acerta."
  def step(%{steps: []} = student, _roll) do
    [{subject_id, subject, topic} = current | rest] = student.topics
    lesson = School.ready(subject_id, topic, "detalhada", 1)
    questions = questions(subject_id, topic, student.slug)
    cards = cards(subject_id, topic)

    %{
      student
      | topics: rest ++ [current],
        steps: pages(lesson) ++ questions ++ cards,
        subject: subject,
        topic: topic,
        last: nil,
        doing: if(lesson, do: "Abrindo o capítulo", else: "Sem capítulo: vai direto às questões"),
        missing: student.missing + if(lesson, do: 0, else: 1)
    }
  end

  def step(%{steps: [{:read, doing} | rest]} = student, _roll),
    do: %{student | steps: rest, doing: doing, last: nil}

  def step(%{steps: [:chapter_done | rest]} = student, _roll),
    do: %{
      student
      | steps: rest,
        doing: "Terminou o capítulo",
        last: nil,
        chapters: student.chapters + 1
    }

  def step(%{steps: [{:answer, kind, doing, retry} | rest]} = student, roll) do
    right? = roll < student.hit
    counter = if right?, do: :right, else: :wrong

    student = %{
      student
      | doing: doing,
        last: counter,
        steps: if(right?, do: rest, else: retry ++ rest)
    }

    student = Map.update!(student, counter, &(&1 + 1))
    if kind == :page, do: student, else: Map.update!(student, kind, &(&1 + 1))
  end

  defp pages(nil), do: []

  defp pages(lesson) do
    pages = Lesson.pages(lesson)
    total = length(pages)

    steps =
      for {{_id, [_task | extra]}, n} <- Enum.with_index(pages, 1),
          step <- [
            {:read, "Lendo a página #{n} de #{total}"},
            {:answer, :page, "Respondeu a pergunta da página #{n}", reinforcement(extra, n)}
          ],
          do: step

    steps ++ [:chapter_done]
  end

  # Quem erra lê outra explicação e tenta de novo, como o aluno real.
  defp reinforcement([], _n), do: []

  defp reinforcement(_extra, n),
    do: [
      {:read, "Lendo o reforço da página #{n}"},
      {:answer, :page, "Tentou de novo a página #{n}", []}
    ]

  defp questions(subject_id, topic, slug) do
    from(q in Question,
      left_join: a in Agent,
      on: a.id == q.agent_id,
      where: q.subject_id == ^subject_id and q.topic_tag == ^topic,
      where: q.review_status in ^Question.usable_statuses(),
      # Questão exclusiva de outro concurso não serve.
      where: is_nil(q.agent_id) or a.contest_slug == ^slug
    )
    |> pick(@questions)
    |> numbered(:questions, "Resolveu a questão")
  end

  defp cards(subject_id, topic) do
    from(c in Card, where: c.subject_id == ^subject_id and c.topic == ^topic and c.is_active)
    |> pick(@cards)
    |> numbered(:cards, "Revisou o card")
  end

  defp pick(query, limit),
    do: Repo.all(from q in query, order_by: fragment("random()"), limit: ^limit, select: q.id)

  defp numbered(ids, kind, text) do
    total = length(ids)
    for {_id, n} <- Enum.with_index(ids, 1), do: {:answer, kind, "#{text} #{n} de #{total}", []}
  end

  @impl true
  def init(_opts), do: {:ok, %{students: [], until: nil, timer: nil}}

  @impl true
  def handle_call({:open, students}, _from, state) do
    if state.timer, do: Process.cancel_timer(state.timer)
    until = if students != [], do: DateTime.add(DateTime.utc_now(), @minutes, :minute)
    state = schedule(%{students: students, until: until, timer: nil})
    {:reply, {:ok, view(state)}, state}
  end

  def handle_call(:snapshot, _from, state), do: {:reply, view(state), state}

  @impl true
  def handle_info(:tick, %{students: []} = state), do: {:noreply, state}

  def handle_info(:tick, state) do
    if DateTime.after?(DateTime.utc_now(), state.until) do
      {:noreply, %{students: [], until: nil, timer: nil}}
    else
      students =
        for s <- state.students,
            do: if(:rand.uniform() < @pace, do: step(s, :rand.uniform()), else: s)

      {:noreply, schedule(%{state | students: students})}
    end
  end

  defp schedule(%{students: []} = state), do: state
  defp schedule(state), do: %{state | timer: Process.send_after(self(), :tick, @tick_ms)}

  defp view(state) do
    hidden = [:slug, :hit, :topics, :steps]
    %{max: @max, until: state.until, students: Enum.map(state.students, &Map.drop(&1, hidden))}
  end
end
