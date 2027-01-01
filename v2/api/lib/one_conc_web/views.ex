defmodule OneConcWeb.Views do
  @moduledoc """
  Define exatamente o que o navegador recebe. `attempt/1` nunca inclui gabarito nem
  comentário; eles só aparecem em `result/1`, depois da entrega.
  """
  alias OneConc.Exams

  @error_types %{
    "deep_conceptual_gap" => "Lacuna Conceitual",
    "rushed_attention_error" => "Leitura Apressada",
    "misconception_or_trap" => "Pegadinha de Banca",
    "strategic_blank" => "Em Branco"
  }

  def attempt(attempt) do
    questions =
      if attempt.status == "em_andamento",
        do: Enum.map(attempt.answers, &open_question/1),
        else: []

    attempt
    |> Map.take(
      ~w(id slot_id title kind area board question_format penalty_factor duration_minutes
                   question_count status error_message started_at deadline_at)a
    )
    |> Map.merge(%{questions: questions, server_now: DateTime.utc_now()})
  end

  defp open_question(answer) do
    question = answer.question

    %{
      id: question.id,
      number: answer.position,
      subject: question.subject_tag,
      topic: question.topic_tag,
      statement: question.statement,
      options: question.options,
      selected_option: answer.selected_option,
      time_spent_ms: answer.time_spent_ms,
      option_switches: answer.option_switches
    }
  end

  def result(attempt) do
    %{
      attempt_id: attempt.id,
      exam_id: attempt.slot_id,
      exam_title: attempt.title,
      kind: attempt.kind,
      area: attempt.area,
      board: attempt.board,
      penalty_factor: attempt.penalty_factor,
      completed_at: attempt.finished_at,
      total_questions: attempt.question_count,
      correct_count: attempt.correct_count,
      wrong_count: attempt.wrong_count,
      blank_count: attempt.blank_count,
      score_percent: attempt.score_percent,
      elapsed_seconds: attempt.elapsed_seconds,
      is_diagnostic: attempt.kind == "diagnostico",
      wrong_diagnoses: for(a <- attempt.answers, a.is_correct != true, do: wrong(a, attempt))
    }
  end

  defp wrong(answer, attempt) do
    question = answer.question
    diagnosis = Exams.diagnosis(answer, attempt)

    %{
      question_id: question.id,
      question_number: answer.position,
      subject: question.subject_tag,
      topic: question.topic_tag,
      statement: question.statement,
      options: question.options,
      selected_option_id: answer.selected_option,
      correct_option_id: hd(question.correct_option_ids),
      error_type: Map.fetch!(@error_types, diagnosis.quadrant),
      diagnosis: diagnosis.summary_pt_br,
      commentary: question.official_commentary,
      sources: question.source_references,
      ai_generated: question.origin == "ia",
      human_reviewed: question.review_status == "aprovada"
    }
  end

  def penalty(attempt) do
    %{
      id: attempt.id,
      exam_id: attempt.slot_id,
      exam_title: attempt.title,
      area: attempt.area,
      abandoned_at: attempt.finished_at,
      answered_count: Enum.count(attempt.answers, & &1.selected_option),
      total_questions: attempt.question_count,
      penalty_points: -attempt.penalty_points
    }
  end

  def review(review) do
    review
    |> Map.take(~w(id kind external_id title source_url payload superseded_candidates)a)
    |> Map.put(:created_at, review.inserted_at)
  end

  def admin_question(question) do
    Map.take(
      question,
      ~w(id board organ exam_year subject_tag topic_tag question_format statement options
                          correct_option_ids official_commentary origin review_status area subject_id source_references)a
    )
  end
end
