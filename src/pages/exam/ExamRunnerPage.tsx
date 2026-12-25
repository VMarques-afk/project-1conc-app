import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flag,
  Loader2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import type { ExamKind, MockExam, WrongQuestionDiagnosis } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useExamFocus } from '../../layouts/ExamFocusLayout.tsx';
import {
  getDiagnosticExamForArea,
  getExamById,
  getExamsForArea,
} from '../../mocks/exams.ts';
import {
  clearCachedLiveExam,
  generateBackgroundExamBatch,
  generateLiveAdaptiveExam,
} from '../../services/liveExamGenerator.ts';

interface ExamRunnerPageProps {
  mode: 'diagnostico' | 'prova';
}

/**
 * Rota /diagnostico e /prova/:id (roda dentro de ExamFocusLayout)
 * - Provas Orientativas / Diagnóstico: geradas automaticamente pela IA a partir da EVOLUÇÃO do aluno.
 * - Prova Avaliativa Real: gerada conforme as EXIGÊNCIAS DA BANCA e o NÍVEL DO CONCURSO.
 */
export function ExamRunnerPage({ mode }: ExamRunnerPageProps) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { student, recordExamSubmission } = useStudentSession();
  const { syncExamMeta, allowCleanExit, elapsedSeconds } = useExamFocus();

  // Metadados base (identifica ID, título, duração e categoria sem usar questões estáticas)
  const examSpec = useMemo(() => {
    if (mode === 'diagnostico') {
      const diag = getDiagnosticExamForArea(student.area);
      return {
        id: diag.id,
        title: diag.title,
        durationMinutes: 25,
        questionCount: 10,
        examKind: 'diagnostico' as ExamKind,
      };
    }

    if (id && id.startsWith('nao-oficial-')) {
      const isMista = id.includes('mista');
      return {
        id,
        title: isMista
          ? `Bateria Mista — ${student.board}`
          : `Treino Livre — ${student.area.toUpperCase()}`,
        durationMinutes: isMista ? 45 : 30,
        questionCount: isMista ? 20 : 15,
        examKind: 'nao_oficial' as ExamKind,
      };
    }

    const found = id ? getExamById(id) : undefined;
    const areaExams = getExamsForArea(student.area);
    const chosen = found ?? areaExams.find((item) => !item.isDiagnostic) ?? areaExams[0];

    const examKind: ExamKind = chosen.examKind
      ? chosen.examKind
      : chosen.isDiagnostic
        ? 'diagnostico'
        : chosen.category === 'revisao'
          ? 'orientativa'
          : 'avaliativa_real';

    return {
      id: chosen.id,
      title: chosen.title,
      durationMinutes: examKind === 'avaliativa_real' ? 60 : 30,
      questionCount: examKind === 'avaliativa_real' ? 30 : 15,
      examKind,
    };
  }, [id, mode, student.area, student.board]);

  const [exam, setExam] = useState<MockExam | null>(null);
  const [loading, setLoading] = useState(true);
  const [isExpandingInBg, setIsExpandingInBg] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D' | 'E'>>({});
  const [confirmUnansweredOpen, setConfirmUnansweredOpen] = useState(false);

  // Expande automaticamente a prova em segundo plano até atingir o tamanho completo
  // (e salva cada novo lote no Supabase para o cérebro crescer e acelerar os próximos alunos!)
  const expandExamInBackground = useCallback(
    async (baseExam: MockExam, targetTotal: number) => {
      if (baseExam.questions.length >= targetTotal) return;
      setIsExpandingInBg(true);
      let currentQuestions = [...baseExam.questions];
      let safetyRounds = 0;

      try {
        while (currentQuestions.length < targetTotal && safetyRounds < 3) {
          const remaining = targetTotal - currentQuestions.length;
          const batchSize = Math.min(8, remaining);
          safetyRounds += 1;

          const extra = await generateBackgroundExamBatch({
            student,
            examKind: examSpec.examKind,
            batchSize,
            existingStatements: currentQuestions.map((q) => q.statement),
          });

          if (extra.length === 0) break;

          const dedupedExtra = extra.filter(
            (q) =>
              !currentQuestions.some(
                (existing) =>
                  existing.statement.trim().toLowerCase() === q.statement.trim().toLowerCase()
              )
          );
          if (dedupedExtra.length === 0) break;

          currentQuestions = [...currentQuestions, ...dedupedExtra];
          setExam((prev) =>
            prev && prev.id === baseExam.id
              ? { ...prev, questions: currentQuestions }
              : prev
          );
        }
      } catch {
        // Silencioso: aluno continua resolvendo normalmente as questões já abertas!
      } finally {
        setIsExpandingInBg(false);
      }
    },
    [examSpec.examKind, student]
  );

  const loadLiveExam = useCallback(
    async (forceNew = false) => {
      setLoading(true);
      setErrorMsg('');
      setCurrentIndex(0);
      setAnswers({});
      try {
        const generated = await generateLiveAdaptiveExam({
          student,
          examId: examSpec.id,
          examKind: examSpec.examKind,
          examTitle: examSpec.title,
          questionCount: examSpec.questionCount,
          durationMinutes: examSpec.durationMinutes,
          forceNew,
        });
        setExam(generated);
        setLoading(false);

        if (generated.questions.length < examSpec.questionCount) {
          void expandExamInBackground(generated, examSpec.questionCount);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Não foi possível preparar sua prova agora.'
        );
        setLoading(false);
      }
    },
    [
      examSpec.durationMinutes,
      examSpec.examKind,
      examSpec.id,
      examSpec.questionCount,
      examSpec.title,
      expandExamInBackground,
      student,
    ]
  );

  useEffect(() => {
    void loadLiveExam(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examSpec.id, examSpec.examKind, student.userId]);

  const answeredCount = Object.keys(answers).length;
  const totalQuestions = exam?.questions.length ?? examSpec.questionCount;
  const currentQuestion = exam?.questions[currentIndex];

  // Mantém a barra de foco sincronizada (cronômetro só dispara quando as questões aparecerem)
  useEffect(() => {
    syncExamMeta({
      examId: examSpec.id,
      examTitle: examSpec.title,
      answeredCount,
      totalQuestions,
      durationMinutes: examSpec.durationMinutes,
      isDiagnostic: examSpec.examKind === 'diagnostico',
      examKind: examSpec.examKind,
      isReady: Boolean(!loading && exam && currentQuestion),
    });
  }, [
    answeredCount,
    currentQuestion,
    exam,
    examSpec.durationMinutes,
    examSpec.examKind,
    examSpec.id,
    examSpec.title,
    loading,
    syncExamMeta,
    totalQuestions,
  ]);

  const handleSelectOption = (optionId: 'A' | 'B' | 'C' | 'D' | 'E') => {
    if (!currentQuestion) return;
    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: optionId,
    }));
  };

  const executeSubmission = () => {
    if (!exam) return;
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

    const scorePercent = Math.round((correctCount / exam.questions.length) * 100);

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
        totalQuestions: exam.questions.length,
        correctCount,
        scorePercent,
        elapsedSeconds,
        isDiagnostic: examSpec.examKind === 'diagnostico',
        wrongDiagnoses,
      },
      examSpec.examKind
    );

    // Limpa cache da tentativa para que a próxima vez gere questões inéditas
    clearCachedLiveExam(student.userId, exam.id);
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

  if (loading) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-6 py-16 text-center shadow-xs">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--accent)]" />
        <h2 className="font-editorial mt-5 text-2xl text-[var(--ink-primary)]">
          {examSpec.examKind === 'avaliativa_real'
            ? `Montando simulado no padrão ${student.board}`
            : 'Preparando seu treino personalizado'}
        </h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
          {examSpec.examKind === 'avaliativa_real'
            ? `Elaborando ${examSpec.questionCount} questões inéditas conforme as exigências da banca ${student.board} e o nível de ${student.targetConcurso}.`
            : 'Analisando seu nível, suas matérias escolhidas e suas lacunas recentes para montar questões sob medida.'}
        </p>
      </div>
    );
  }

  if (errorMsg || !exam || !currentQuestion) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-3xl border border-red-200 bg-red-50 px-6 py-14 text-center">
        <AlertCircle className="h-8 w-8 text-red-600" />
        <h2 className="mt-4 text-lg font-bold text-red-950">
          Não foi possível gerar a prova agora
        </h2>
        <p className="mt-2 max-w-md text-xs text-red-800">{errorMsg}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadLiveExam(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </button>
          <button
            type="button"
            onClick={() => {
              allowCleanExit();
              navigate('/provas', { replace: true });
            }}
            className="rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            Voltar para Provas
          </button>
        </div>
      </div>
    );
  }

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

        <div className="flex flex-wrap items-center gap-3">
          {isExpandingInBg && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent)]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Completando prova ({totalQuestions}/{examSpec.questionCount})...
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
            Gabarito ao finalizar
          </span>
          <button
            type="button"
            onClick={() => void loadLiveExam(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <RefreshCw className="h-3 w-3" />
            Novas com IA
          </button>
        </div>
      </div>

      {/* Cartão da Questão Atual */}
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

        {/* Alternativas */}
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

      {/* Rodapé de Navegação */}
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

      {/* Confirmação para itens em branco */}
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
              questões. Itens não marcados serão contabilizados no diagnóstico final.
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
