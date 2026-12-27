defmodule OneConc.School do
  @moduledoc """
  A escola: uma trilha com os tópicos do edital, aulas com mini tarefas, desafio final e
  revisões marcadas. O navegador nunca recebe a resposta de uma tarefa antes da hora.

    * pergunta da página: errou, ganha um reforço e outra pergunta; acabaram os reforços, vê a
      resposta explicada e segue;
    * desafio final: 70% conclui o tópico;
    * "já sei": quem acerta 80% do desafio pula a aula;
    * revisão: o desafio volta em intervalos crescentes, mais curtos com a prova perto.
  """
  import Ecto.Query
  alias OneConc.AI.Quota
  alias OneConc.Exams.Trends
  alias OneConc.{Repo, Students, Study}
  alias OneConc.School.{Books, Lesson, Pace, Progress}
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
    now = DateTime.utc_now()

    topics =
      forecast.topics
      |> order(subjects, pace)
      |> Enum.with_index()
      |> Enum.map(fn {topic, index} ->
        done = progress[{topic.subject_id, topic.topic}]

        Map.merge(topic, %{
          essential: index < pace.fits,
          status: status(done, now),
          score: done && done.best_score,
          review_at: done && done.review_at
        })
      end)

    %{
      pace: Map.put(pace, :phase, phase.label),
      days_left: days_left,
      contest: contest && Map.take(contest, ~w(id organ role board)a),
      forecast: Map.take(forecast, [:sample, :confidence]),
      topics: topics,
      next: next(topics),
      done: Enum.count(topics, &(&1.status in ~w(concluida dispensada revisar)))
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

  defp status(nil, _now), do: "nova"
  defp status(%{status: "em_andamento"}, _now), do: "em_andamento"

  defp status(%{review_at: at, status: status}, now),
    do: if(at && DateTime.compare(at, now) != :gt, do: "revisar", else: status)

  # Terminar o que começou, depois revisar o que está vencendo, depois avançar.
  defp next(topics) do
    Enum.find_value(["em_andamento", "revisar", "nova"], fn status ->
      Enum.find(topics, &(&1.status == status))
    end)
  end

  defp progress(user_id) do
    from(p in Progress, where: p.user_id == ^user_id)
    |> Repo.all()
    |> Map.new(&{{&1.subject_id, &1.topic}, &1})
  end

  @doc "Os livros do aluno, com a situação de cada capítulo."
  def books(profile) do
    progress = progress(profile.user_id)
    now = DateTime.utc_now()

    for book <- Books.for_student(profile) do
      %{
        id: book.id,
        name: book.name,
        group: book.group,
        topics:
          for(
            topic <- book.syllabus_topics,
            do: %{topic: topic, status: status(progress[{book.id, topic}], now)}
          )
      }
    end
  end

  # --- Abrir uma aula -----------------------------------------------------------------------

  @doc "Devolve `{:ok, :preparing}` enquanto a aula é escrita, ou `{:ok, aula, progresso}`."
  def open(profile, subject_id, topic) do
    with {:ok, subject} <- find_topic(profile, subject_id, topic) do
      progress =
        Repo.get_by(Progress, user_id: profile.user_id, subject_id: subject_id, topic: topic)

      case started(progress) || find(subject_id, topic, depth(profile)) do
        nil -> prepare(profile, subject.id, topic)
        lesson -> {:ok, lesson, enroll(profile.user_id, lesson, progress)}
      end
    end
  end

  defp find_topic(profile, subject_id, topic) do
    subject = profile |> Books.for_student() |> Enum.find(&(&1.id == subject_id))
    if subject && topic in subject.syllabus_topics, do: {:ok, subject}, else: {:error, :not_found}
  end

  def depth(profile) do
    count = profile |> Study.subjects() |> Enum.map(&length(&1.syllabus_topics)) |> Enum.sum()
    days_left = Study.days_left(profile, Students.today())
    Pace.choose(days_left, profile.daily_minutes, Plan.phase(days_left), count).depth
  end

  # Quem já começou continua na mesma versão, mesmo que o ritmo mude.
  defp started(%{lesson_id: id}) when is_binary(id),
    do: Repo.one(from l in valid_lessons(), where: l.id == ^id)

  defp started(_none), do: nil

  def find(subject_id, topic, depth) do
    Repo.one(
      from l in valid_lessons(),
        where: l.subject_id == ^subject_id and l.topic == ^topic and l.depth == ^depth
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
        lesson_id: lesson.id
      },
      on_conflict: [set: [lesson_id: lesson.id, answers: %{}, updated_at: DateTime.utc_now()]],
      conflict_target: [:user_id, :subject_id, :topic]
    )

    Repo.get_by!(Progress, user_id: user_id, subject_id: lesson.subject_id, topic: lesson.topic)
  end

  defp prepare(profile, subject_id, topic) do
    args = %{subject_id: subject_id, topic: topic, depth: depth(profile)}

    case last_job(args) do
      %{state: state} when state in ~w(available scheduled executing retryable) ->
        {:ok, :preparing}

      %{state: "cancelled", age: age} when age < @retry_after_seconds ->
        fallback(profile, subject_id, topic)

      _none ->
        with :ok <- Quota.consume(profile.user_id, :lesson) do
          args |> CreateLesson.new() |> Oban.insert!()
          {:ok, :preparing}
        end
    end
  end

  # Aula em outra profundidade é melhor que nenhuma.
  defp fallback(profile, subject_id, topic) do
    case Enum.find_value(Pace.depths(), &find(subject_id, topic, &1)) do
      nil -> {:error, :lesson_unavailable}
      lesson -> {:ok, lesson, enroll(profile.user_id, lesson, nil)}
    end
  end

  def last_job(args) do
    worker = inspect(CreateLesson)
    since = DateTime.add(DateTime.utc_now(), -@job_window_minutes, :minute)
    key = Map.take(args, [:subject_id, :topic, :depth])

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

      {:ok,
       %{
         mode: mode,
         passed: passed?,
         score: score,
         review_at: progress.review_at,
         tasks: Enum.map(results, &challenge_feedback(&1, mode, passed?)),
         summary: if(passed? or mode != "ja_sei", do: lesson.content["summary"], else: [])
       }}
    end)
  end

  def finish(_profile, _lesson_id, _answers), do: {:error, :invalid_answer}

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
