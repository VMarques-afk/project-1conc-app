import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flag,
  Lock,
} from 'lucide-react';
import type { ExamKind, WrongQuestionDiagnosis } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useExamFocus } from '../../layouts/ExamFocusLayout.tsx';
import {
  getDiagnosticExamForArea,
  getExamById,
  getExamsForArea,
} from '../../mocks/exams.ts';

interface ExamRunnerPageProps {
  mode: 'diagnostico' | 'prova';
}

/**
 * Rota /diagnostico e /prova/:id (roda dentro de ExamFocusLayout)
 * - ZERO correção em tempo real: apenas seleção de alternativas.
 * - Botão "Finalizar Prova" redireciona para /prova/:id/resultado com diagnóstico completo.
 */
export function ExamRunnerPage({ mode }: ExamRunnerPageProps) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { student, recordExamSubmission } = useStudentSession();
  const { syncExamMeta, allowCleanExit, elapsedSeconds } = useExamFocus();

  const exam = useMemo(() => {
    if (mode === 'diagnostico') {
      return getDiagnosticExamForArea(student.area);
    }
    if (id) {
      const found = getExamById(id);
      if (found) return found;
    }
    const areaExams = getExamsForArea(student.area);
    return areaExams.find((item) => !item.isDiagnostic) ?? areaExams[0];
  }, [id, mode, student.area]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D' | 'E'>>({});
  const [confirmUnansweredOpen, setConfirmUnansweredOpen] = useState(false);

  const answeredCount = Object.keys(answers).length;
  const totalQuestions = exam.questions.length;
  const currentQuestion = exam.questions[currentIndex];

  const resolvedExamKind: ExamKind = exam.examKind
    ? exam.examKind
    : exam.isDiagnostic
      ? 'diagnostico'
      : exam.category === 'revisao'
        ? 'orientativa'
        : 'avaliativa_real';

  // Mantém a barra blindada sincronizada com progresso atual
  useEffect(() => {
    syncExamMeta({
      examId: exam.id,
      examTitle: exam.title,
      answeredCount,
      totalQuestions,
      durationMinutes: exam.durationMinutes,
      isDiagnostic: Boolean(exam.isDiagnostic),
      examKind: resolvedExamKind,
    });
  }, [
    answeredCount,
    exam.durationMinutes,
    exam.id,
    exam.isDiagnostic,
    exam.title,
    resolvedExamKind,
    syncExamMeta,
    totalQuestions,
  ]);

  const handleSelectOption = (optionId: 'A' | 'B' | 'C' | 'D' | 'E') => {
    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: optionId,
    }));
  };

  const executeSubmission = () => {
    let correctCount = 0;
    const wrongDiagnoses: WrongQuestionDiagnosis[] = [];

    exam.questions.forEach((question, index) => {
      const selected = answers[question.id] ?? null;
      if (selected === question.correctOptionId) {
        correctCount += 1;
      } else {
        wrongDiagnoses.push({
          questionId: question.id,
          questionNumber: index + 1,
          subject: question.subject,
          topic: question.topic,
          selectedOptionId: selected,
          correctOptionId: question.correctOptionId,
          statementExcerpt:
            question.statement.length > 135
              ? `${question.statement.slice(0, 135)}...`
              : question.statement,
          gapSummary: question.errorReasonHint,
          howToFix: question.correctionAction,
          recommendedMaterialTitle: question.recommendedMaterialTitle,
        });
      }
    });

    const scorePercent = Math.round((correctCount / totalQuestions) * 100);

    recordExamSubmission(
      {
        examId: exam.id,
        examTitle: exam.title,
        area: exam.area,
        board: exam.board,
        completedAt: new Date().toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        totalQuestions,
        correctCount,
        scorePercent,
        elapsedSeconds,
        isDiagnostic: Boolean(exam.isDiagnostic),
        wrongDiagnoses,
      },
      resolvedExamKind
    );

    // Libera a saída limpa do ExamFocusLayout sem acionar o modal punitivo
    allowCleanExit();
    navigate(`/prova/${exam.id}/resultado`, { replace: true });
  };

  const handleFinishClick = () => {
    if (answeredCount < totalQuestions) {
      setConfirmUnansweredOpen(true);
      return;
    }
    executeSubmission();
  };

  return (
    <div className="animate-fade-slide space-y-6">
      {/* Navegador minimalista de questões */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {exam.questions.map((q, idx) => {
            const isCurrent = idx === currentIndex;
            const isAnswered = Boolean(answers[q.id]);

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold transition ${
                  isCurrent
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : isAnswered
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
          <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
          Gabarito liberado somente ao finalizar
        </span>
      </div>

      {/* Cartão da Questão Atual (Sem correção em tempo real) */}
      <article className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)]">
              Questão {currentIndex + 1} de {totalQuestions}
            </span>
            <span className="text-xs font-semibold text-[var(--ink-primary)]">
              {currentQuestion.subject}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">• {currentQuestion.topic}</span>
          </div>
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
            Banca {currentQuestion.board} • {currentQuestion.difficulty}
          </span>
        </div>

        <p className="mt-6 text-[15px] leading-relaxed text-[var(--ink-primary)] sm:text-base">
          {currentQuestion.statement}
        </p>

        {/* Alternativas (apenas seleção, sem feedback certo/errado) */}
        <div className="mt-6 space-y-2.5">
          {currentQuestion.options.map((option) => {
            const isSelected = answers[currentQuestion.id] === option.id;

            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectOption(option.id)}
                className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/75 ring-2 ring-[var(--accent-ring)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] hover:border-[var(--border-strong)] hover:bg-white'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white'
                      : 'border border-[var(--border-strong)] bg-white text-[var(--ink-secondary)]'
                  }`}
                >
                  {option.id}
                </span>
                <span className="pt-0.5 text-sm leading-relaxed text-[var(--ink-primary)]">
                  {option.text}
                </span>
              </button>
            );
          })}
        </div>
      </article>

      {/* Rodapé de Navegação + Botão Finalizar Prova */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Questão Anterior
        </button>

        <div className="flex items-center gap-2.5">
          {currentIndex < totalQuestions - 1 && (
            <button
              type="button"
              onClick={() => setCurrentIndex((prev) => Math.min(totalQuestions - 1, prev + 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-border)]/40"
            >
              Próxima Questão
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleFinishClick}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
          >
            <Flag className="h-3.5 w-3.5" />
            Finalizar Prova
          </button>
        </div>
      </div>

      {/* Confirmação suave caso existam questões em branco antes de entregar */}
      {confirmUnansweredOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="animate-fade-slide w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-white p-6 shadow-xl">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" />
              <h2 className="text-base font-bold text-[var(--ink-primary)]">
                Entregar prova com itens em branco?
              </h2>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Você respondeu{' '}
              <strong>
                {answeredCount} de {totalQuestions}
              </strong>{' '}
              questões. Itens não marcados serão contabilizados como lacunas no Mini-Box de
              Diagnóstico de Erros.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmUnansweredOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              >
                Revisar questões
              </button>
              <button
                type="button"
                onClick={executeSubmission}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Entregar agora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
