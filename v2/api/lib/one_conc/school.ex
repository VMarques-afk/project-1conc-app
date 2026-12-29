defmodule OneConc.School do
  @moduledoc """
  A escola: uma trilha com os tópicos do edital, aulas com mini tarefas, desafio final e
  revisões marcadas. Cada tópico tem três níveis, e o `Professor` diz em qual o aluno está. O navegador nunca recebe a resposta de uma tarefa antes da hora.

    * pergunta da página: errou, ganha um reforço e outra pergunta; acabaram os reforços, vê a
      resposta explicada e segue;
    * desafio final: 70% conclui o nível e abre o próximo;
    * "já sei": quem acerta 80% do desafio pula a aula;
    * revisão: o desafio volta em intervalos crescentes, mais curtos com a prova perto.
  """
  import Ecto.Query
  alias OneConc.AI.Quota
  alias OneConc.Exams.Trends
  alias OneConc.{Repo, Students, Study}
  alias OneConc.School.{Books, Lesson, Pace, Professor, Progress}
  alias OneConc.Study.Plan
  alias OneConc.Workers.CreateLesson

  @pass 0.7
  @skip_pass 0.8
  # Dias até rever, conforme as revisões seguidas com sucesso.
  @review_days [1, 3, 7, 15, 30]
  @job_window_minutes 15
  @retry_after_seconds 120

  # --- Trilha -------------------------------------------------------------------------------

  def trail(profile) do
    contest = Study.contest(profile)
    subjects = Study.subjects(profile, contest)
    days_left = Study.days_left(profile, Students.today())
    phase = Plan.phase(days_left)
    count = subjects |> Enum.map(&length(&1.syllabus_topics)) |> Enum.sum()
    pace = Pace.choose(days_left, profile.daily_minutes, phase, count)

    forecast =
      Trends.forecast(%{
        board: profile.board,
        organ: contest && contest.organ,
        subjects: subjects
      })

    progress = progress(profile.user_id)
    levels = Professor.levels(profile.user_id, Enum.map(subjects, & &1.id))
    now = DateTime.utc_now()

    topics =
      forecast.topics
      |> order(subjects, pace)
      |> Enum.with_index()
      |> Enum.map(fn {topic, index} ->
        rows = progress[{topic.subject_id, topic.topic}] || []
        entry = levels[topic.subject_id].level

        topic
        |> Map.put(:essential, index < pace.fits)
        |> Map.merge(Professor.topic(rows, entry, pace.levels, now))
      end)

    %{
      pace: Map.put(pace, :phase, phase.label),
      days_left: days_left,
      contest: contest && Map.take(contest, ~w(id organ role board)a),
      forecast: Map.take(forecast, [:sample, :confidence]),
      topics: topics,
      next: next(topics),
      done:
        Enum.count(
          topics,
          &(&1.status in ~w(concluida dispensada) or
              (&1.status == "revisar" and (pace.levels == 1 or &1.level == Professor.top())))
        )
    }
  end

  # Com pouco tempo, começa pelo que mais cai. Com tempo, segue a ordem do conteúdo,
  # alternando as disciplinas, das mais pesadas para as mais leves.
  defp order(topics, _subjects, %{depth: "rapida"}), do: topics

  defp order(topics, subjects, %{fits: fits, topics: count}) when fits < count,
    do: order(topics, subjects, %{depth: "rapida"})

  defp order(topics, subjects, _pace) do
    position =
      for {subject, s} <- Enum.with_index(subjects),
          {topic, t} <- Enum.with_index(subject.syllabus_topics),
          into: %{},
          do: {{subject.id, topic}, {t, s}}

    Enum.sort_by(topics, &position[{&1.subject_id, &1.topic}])
  end

  # Terminar o que começou, revisar o que está vencendo, subir de nível e só então abrir assunto.
  defp next(topics) do
    Enum.find_value(["em_andamento", "revisar", "avancar", "nova"], fn status ->
      Enum.find(topics, &(&1.status == status))
    end)
  end

  defp progress(user_id) do
    from(p in Progress, where: p.user_id == ^user_id)
    |> Repo.all()
    |> Enum.group_by(&{&1.subject_id, &1.topic})
  end

  @doc "Os livros do aluno, com a situação de cada capítulo."
  def books(profile) do
    progress = progress(profile.user_id)
    now = DateTime.utc_now()
    books = Books.for_student(profile)
    levels = Professor.levels(profile.user_id, Enum.map(books, & &1.id))
    pace = pace(profile)

    for book <- books do
      professor = levels[book.id]

      %{
        id: book.id,
        name: book.name,
        group: book.group,
        # O nivelamento usa o banco de questões, que não cobre os livros de base.
        professor: Map.put(professor, :placement, book.group == "edital"),
        topics:
          for(
            topic <- book.syllabus_topics,
            do:
              (progress[{book.id, topic}] || [])
              |> Professor.topic(professor.level, pace.levels, now)
              |> Map.put(:topic, topic)
          )
      }
    end
  end

  # --- Abrir uma aula -----------------------------------------------------------------------

  @doc """
  Devolve `{:ok, :preparing, nível}` enquanto a aula é escrita, ou `{:ok, aula, progresso}`. Sem
  `level`, o Professor escolhe; o aluno também pode pedir outro nível.
  """
  def open(profile, subject_id, topic, level \\ nil) do
    with {:ok, subject} <- find_topic(profile, subject_id, topic),
         {:ok, rows, level} <- choose_level(profile, subject.id, topic, level) do
      progress = Enum.find(rows, &(&1.level == level))

      case started(progress) || find(subject_id, topic, pace(profile).depth, level) do
        nil -> prepare(profile, subject.id, topic, level)
        lesson -> {:ok, lesson, enroll(profile.user_id, lesson, progress)}
      end
    end
  end

  defp choose_level(profile, subject_id, topic, wanted) do
    rows = progress(profile.user_id)[{subject_id, topic}] || []

    cond do
      wanted == nil ->
        entry = Professor.level(profile.user_id, subject_id).level
        state = Professor.topic(rows, entry, pace(profile).levels, DateTime.utc_now())
        {:ok, rows, state.level}

      wanted in 1..Professor.top()//1 ->
        {:ok, rows, wanted}

      true ->
        {:error, :not_found}
    end
  end

  @doc "O tópico visto pelo Professor: níveis vencidos, nível do aluno e o motivo."
  def professor(user_id, lesson) do
    passed =
      Repo.all(
        from p in Progress,
          where:
            p.user_id == ^user_id and p.subject_id == ^lesson.subject_id and
              p.topic == ^lesson.topic and p.status != "em_andamento",
          order_by: p.level,
          select: p.level
      )

    user_id |> Professor.level(lesson.subject_id) |> Map.put(:passed, passed)
  end

  @doc "A disciplina do plano do aluno que aceita nivelamento."
  def placement_subject(profile, subject_id) do
    if Enum.any?(Study.subjects(profile), &(&1.id == subject_id)),
      do: {:ok, subject_id},
      else: {:error, :not_found}
  end

  defp find_topic(profile, subject_id, topic) do
    subject = profile |> Books.for_student() |> Enum.find(&(&1.id == subject_id))
    if subject && topic in subject.syllabus_topics, do: {:ok, subject}, else: {:error, :not_found}
  end

  def pace(profile) do
    count = profile |> Study.subjects() |> Enum.map(&length(&1.syllabus_topics)) |> Enum.sum()
    days_left = Study.days_left(profile, Students.today())
    Pace.choose(days_left, profile.daily_minutes, Plan.phase(days_left), count)
  end

  # Quem já começou continua na mesma versão, mesmo que o ritmo mude.
  defp started(%{lesson_id: id}) when is_binary(id),
    do: Repo.one(from l in valid_lessons(), where: l.id == ^id)

  defp started(_none), do: nil

  def find(subject_id, topic, depth, level) do
    Repo.one(
      from l in valid_lessons(),
        where:
          l.subject_id == ^subject_id and l.topic == ^topic and l.depth == ^depth and
            l.level == ^level
    )
  end

  # Aula em formato antigo ou baseada em trecho que deixou de valer não é mais entregue.
  defp valid_lessons do
    from l in Lesson,
      where:
        l.is_active and
          fragment("?->>'version' = ?", l.content, ^to_string(Lesson.version())) and
          fragment(
            "not exists (select 1 from knowledge_chunks k where k.id = any(?) and not k.is_active)",
            l.chunk_ids
          )
  end

  defp enroll(_user_id, %{id: id}, %{lesson_id: id} = progress), do: progress

  defp enroll(user_id, lesson, _progress) do
    # A versão da aula mudou: as respostas antigas não servem, mas o domínio continua.
    Repo.insert!(
      %Progress{
        user_id: user_id,
        subject_id: lesson.subject_id,
        topic: lesson.topic,
        level: lesson.level,
        lesson_id: lesson.id
      },
      on_conflict: [set: [lesson_id: lesson.id, answers: %{}, updated_at: DateTime.utc_now()]],
      conflict_target: [:user_id, :subject_id, :topic, :level]
    )

    Repo.get_by!(Progress,
      user_id: user_id,
      subject_id: lesson.subject_id,
      topic: lesson.topic,
      level: lesson.level
    )
  end

  defp prepare(profile, subject_id, topic, level) do
    args = %{subject_id: subject_id, topic: topic, depth: pace(profile).depth, level: level}

    case last_job(args) do
      %{state: state} when state in ~w(available scheduled executing retryable) ->
        {:ok, :preparing, level}

      %{state: "cancelled", age: age} when age < @retry_after_seconds ->
        fallback(profile, subject_id, topic, level)

      _none ->
        with :ok <- Quota.consume(profile.user_id, :lesson) do
          args |> CreateLesson.new() |> Oban.insert!()
          {:ok, :preparing, level}
        end
    end
  end

  # Aula em outra profundidade é melhor que nenhuma.
  defp fallback(profile, subject_id, topic, level) do
    case Enum.find_value(Pace.depths(), &find(subject_id, topic, &1, level)) do
      nil -> {:error, :lesson_unavailable}
      lesson -> {:ok, lesson, enroll(profile.user_id, lesson, nil)}
    end
  end

  def last_job(args) do
    worker = inspect(CreateLesson)
    since = DateTime.add(DateTime.utc_now(), -@job_window_minutes, :minute)
    key = Map.take(args, [:subject_id, :topic, :depth, :level])

    job =
      Repo.one(
        from j in Oban.Job,
          where: j.worker == ^worker and j.inserted_at > ^since,
          where: fragment("? @> ?", j.args, type(^key, :map)),
          order_by: [desc: j.id],
          limit: 1
      )

    job &&
      %{
        state: job.state,
        age: DateTime.diff(DateTime.utc_now(), job.cancelled_at || job.inserted_at)
      }
  end

  # --- Fazer a aula -------------------------------------------------------------------------

  @doc "Corrige a pergunta atual de uma página."
  def answer(user_id, lesson_id, question_id, answer) do
    with_progress(user_id, lesson_id, fn lesson, progress ->
      page =
        Enum.find(Lesson.pages(lesson), fn {_id, list} ->
          List.keymember?(list, question_id, 0)
        end)

      with {page_id, questions} <- page,
           state = progress.answers[page_id] || %{"tries" => 0, "done" => false},
           index = Enum.find_index(questions, &(elem(&1, 0) == question_id)),
           true <- index <= state["tries"] do
        # Clique repetido ou outra aba: devolve a situação atual, sem contar de novo.
        if state["done"] or index < state["tries"] do
          {:ok, feedback(lesson, page_id, state)}
        else
          correct? = questions |> Enum.at(index) |> elem(1) |> Lesson.correct?(answer)
          tries = state["tries"] + 1

          state = %{
            "tries" => tries,
            "correct" => correct?,
            "done" => correct? or tries >= length(questions)
          }

          update!(progress, answers: Map.put(progress.answers, page_id, state))
          {:ok, feedback(lesson, page_id, state)}
        end
      else
        _unknown_or_ahead -> {:error, :not_found}
      end
    end)
  end

  @doc """
  Situação de uma página: a última pergunta respondida, já explicada, e o próximo reforço, se
  ela ainda não terminou. `nil` se nada foi respondido.
  """
  def feedback(lesson, page_id, %{"tries" => tries} = state) do
    {_id, questions} = List.keyfind(Lesson.pages(lesson), page_id, 0)
    {id, task} = Enum.at(questions, tries - 1)

    %{
      done: state["done"],
      correct: state["correct"],
      tries: tries,
      question: Lesson.public(id, task),
      answer: task["answer"],
      explanation: task["explanation"],
      reinforcement: unless(state["done"], do: reinforcement(lesson, page_id, questions, tries))
    }
  end

  def feedback(_lesson, _page_id, nil), do: nil

  defp reinforcement(lesson, "b" <> number, questions, tries) do
    block = Enum.at(lesson.content["blocks"], String.to_integer(number) - 1)
    text = Enum.at(block["reinforcements"], tries - 1)
    {id, task} = Enum.at(questions, tries)

    %{
      explanation: text["explanation"],
      example: text["example"],
      question: Lesson.public(id, task)
    }
  end

  @doc """
  Corrige o desafio final. O tipo é decidido aqui: revisão, se o tópico já foi concluído; aula,
  se todas as páginas foram feitas; nos demais casos, é o "já sei".
  """
  def finish(profile, lesson_id, answers) when is_map(answers) do
    with_progress(profile.user_id, lesson_id, fn lesson, progress ->
      results =
        for {id, task} <- Lesson.challenge_tasks(lesson),
            do: {id, task, Lesson.correct?(task, answers[id])}

      score = Enum.count(results, &elem(&1, 2)) / length(results)
      mode = mode(lesson, progress)
      passed? = score >= if(mode == "ja_sei", do: @skip_pass, else: @pass)
      days_left = Study.days_left(profile, Students.today())
      changes = outcome(mode, passed?, progress, days_left)

      progress =
        update!(
          progress,
          Map.merge(changes, %{
            best_score: Enum.max([score, progress.best_score || 0.0]),
            tries: progress.tries + 1
          })
        )

      if passed?, do: retire_lower_reviews(progress)

      {:ok,
       %{
         mode: mode,
         passed: passed?,
         score: score,
         review_at: progress.review_at,
         level: lesson.level,
         advice:
           Professor.advise(%{
             mode: mode,
             passed: passed?,
             level: lesson.level,
             tries: progress.tries,
             passed_levels: professor(profile.user_id, lesson).passed,
             pages: missed_pages(results)
           }),
         tasks: Enum.map(results, &challenge_feedback(&1, mode, passed?)),
         summary: if(passed? or mode != "ja_sei", do: lesson.content["summary"], else: [])
       }}
    end)
  end

  def finish(_profile, _lesson_id, _answers), do: {:error, :invalid_answer}

  # Quem revisa o nível mais alto revisa também o que está por baixo dele.
  defp retire_lower_reviews(progress) do
    Repo.update_all(
      from(p in Progress,
        where:
          p.user_id == ^progress.user_id and p.subject_id == ^progress.subject_id and
            p.topic == ^progress.topic and p.level < ^progress.level
      ),
      set: [review_at: nil]
    )
  end

  defp missed_pages(results) do
    for({_id, %{"page" => page}, false} <- results, is_integer(page), do: page)
    |> Enum.uniq()
    |> Enum.sort()
  end

  defp mode(_lesson, %{status: status}) when status in ["concluida", "dispensada"], do: "revisao"

  defp mode(lesson, progress) do
    if Enum.all?(Lesson.pages(lesson), fn {id, _} -> progress.answers[id]["done"] end),
      do: "aula",
      else: "ja_sei"
  end

  # Quem passa vê tudo. Quem não passa sabe o que errou, mas não a resposta: vai tentar de novo.
  # No "já sei" sem sucesso, nem isso, porque a aula ainda vai cobrar as mesmas ideias.
  defp challenge_feedback({id, _task, _correct?}, "ja_sei", false),
    do: %{id: id, correct: nil, answer: nil, explanation: nil}

  defp challenge_feedback({id, _task, correct?}, _mode, false),
    do: %{id: id, correct: correct?, answer: nil, explanation: nil}

  defp challenge_feedback({id, task, correct?}, _mode, true),
    do: %{id: id, correct: correct?, answer: task["answer"], explanation: task["explanation"]}

  defp outcome("aula", true, _progress, days_left), do: completed("concluida", 0, days_left)
  # Quem já sabia começa com um intervalo maior.
  defp outcome("ja_sei", true, _progress, days_left), do: completed("dispensada", 2, days_left)

  defp outcome("revisao", true, progress, days_left) do
    stage = min(progress.stage + 1, length(@review_days) - 1)
    %{stage: stage, review_at: review_at(stage, days_left)}
  end

  defp outcome("revisao", false, _progress, days_left),
    do: %{stage: 0, review_at: review_at(0, days_left)}

  defp outcome(_mode, false, _progress, _days_left), do: %{}

  defp completed(status, stage, days_left),
    do: %{
      status: status,
      stage: stage,
      completed_at: DateTime.utc_now(),
      review_at: review_at(stage, days_left)
    }

  @doc false
  def review_at(stage, days_left) do
    days = Enum.at(@review_days, stage)
    days = if days_left, do: min(days, max(1, div(days_left, 4))), else: days
    DateTime.add(DateTime.utc_now(), days, :day)
  end

  # Duas abas abertas não perdem respostas uma da outra.
  defp with_progress(user_id, lesson_id, fun) do
    with {:ok, id} <- Ecto.UUID.cast(lesson_id) do
      Repo.transaction(fn ->
        progress =
          Repo.one(
            from p in Progress,
              where: p.user_id == ^user_id and p.lesson_id == ^id,
              lock: "for update"
          )

        with %Progress{} <- progress,
             {:ok, result} <- fun.(Repo.get!(Lesson, id), progress) do
          result
        else
          {:error, reason} -> Repo.rollback(reason)
          nil -> Repo.rollback(:not_found)
        end
      end)
    else
      :error -> {:error, :not_found}
    end
  end

  defp update!(progress, changes),
    do: progress |> Ecto.Changeset.change(changes) |> Repo.update!()
end
