import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flag,
  Loader2,
  Lock,
  Play,
  WifiOff,
} from 'lucide-react';
import type { AnswerPayload, ExamAttempt } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useExamFocus } from '../../layouts/ExamFocusLayout.tsx';
import { api, ApiError, errorMessage } from '../../services/api.ts';

const PREPARING_POLL_MS = 3000;
const RETRY_SAVE_MS = 5000;

type Answers = Record<string, AnswerPayload>;

function answersFrom(attempt: ExamAttempt): Answers {
  return Object.fromEntries(
    attempt.questions.map((q) => [
      q.id,
      {
        questionId: q.id,
        selectedOption: q.selectedOption,
        timeSpentMs: q.timeSpentMs,
        optionSwitches: q.optionSwitches,
      },
    ])
  );
}

/**
 * Rotas /diagnostico e /prova/:id.
 * O servidor monta, cronometra e corrige a prova. Aqui só exibimos as questões e salvamos
 * cada resposta; recarregar a página continua de onde o aluno parou.
 */
export function ExamRunnerPage({ mode }: { mode: 'diagnostico' | 'prova' }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { student, refresh } = useStudentSession();
  const { syncExamMeta, allowCleanExit, remainingSeconds } = useExamFocus();
  const slotId = mode === 'diagnostico' ? `diagnostico-${student.area}` : (id ?? '');

  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [unstable, setUnstable] = useState(false);
  const [confirmUnansweredOpen, setConfirmUnansweredOpen] = useState(false);

  // Fonte da verdade para gravações, sem depender do ciclo de renderização.
  const answersRef = useRef<Answers>({});
  const unsavedRef = useRef(new Set<string>());
  const savingRef = useRef(new Set<string>());
  const visibleSinceRef = useRef(Date.now());
  const submittingRef = useRef(false);
  const receivedAtRef = useRef(0);

  const receive = useCallback((next: ExamAttempt) => {
    answersRef.current = answersFrom(next);
    setAnswers(answersRef.current);
    visibleSinceRef.current = Date.now();
    receivedAtRef.current = performance.now();
    setAttempt(next);
  }, []);

  const open = useCallback(async () => {
    setErrorMsg('');
    setAttempt(null);
    try {
      receive(await api.openExam(slotId));
    } catch (error) {
      setErrorMsg(errorMessage(error));
    }
  }, [receive, slotId]);

  useEffect(() => {
    void open();
  }, [open]);

  // Enquanto a IA prepara a prova, consulta o servidor de tempos em tempos.
  const attemptId = attempt?.id;
  const isPreparing = attempt?.status === 'preparando';
  useEffect(() => {
    if (!isPreparing || !attemptId) return;
    const timer = window.setInterval(() => {
      api.attempt(attemptId).then(receive, () => undefined); // tenta de novo no próximo ciclo
    }, PREPARING_POLL_MS);
    return () => window.clearInterval(timer);
  }, [attemptId, isPreparing, receive]);

  const question = attempt?.questions[currentIndex];
  const total = attempt?.questionCount ?? 0;
  const answeredCount = useMemo(
    () => Object.values(answers).filter((a) => a.selectedOption !== null).length,
    [answers]
  );

  const save = useCallback(
    async (questionId: string) => {
      if (!attemptId) return;
      unsavedRef.current.add(questionId);
      setHasUnsaved(true);
      // Um envio por vez: em paralelo, o mais antigo poderia chegar por último e valer.
      if (savingRef.current.has(questionId)) return;
      savingRef.current.add(questionId);
      try {
        let snapshot;
        do {
          snapshot = answersRef.current[questionId];
          await api.saveAnswer(attemptId, snapshot);
        } while (answersRef.current[questionId] !== snapshot);
        unsavedRef.current.delete(questionId);
      } catch (error) {
        // Prazo encerrado ou prova já fechada: repetir não adianta.
        if (error instanceof ApiError && error.status === 409) unsavedRef.current.clear();
        else setUnstable(true);
      } finally {
        savingRef.current.delete(questionId);
      }
      setHasUnsaved(unsavedRef.current.size > 0);
    },
    [attemptId]
  );

  useEffect(() => {
    if (!hasUnsaved) {
      setUnstable(false);
      return;
    }
    const timer = window.setInterval(() => {
      setUnstable(true); // passou do tempo normal de um envio
      unsavedRef.current.forEach((questionId) => void save(questionId));
    }, RETRY_SAVE_MS);
    return () => window.clearInterval(timer);
  }, [hasUnsaved, save]);

  /** Soma o tempo em que a questão atual ficou na tela. */
  const updateCurrent = useCallback(
    (selectedOption?: string) => {
      if (!question) return;
      const now = Date.now();
      const previous = answersRef.current[question.id];
      const changed =
        selectedOption !== undefined &&
        previous.selectedOption !== null &&
        previous.selectedOption !== selectedOption;

      answersRef.current = {
        ...answersRef.current,
        [question.id]: {
          ...previous,
          selectedOption: selectedOption ?? previous.selectedOption,
          timeSpentMs: previous.timeSpentMs + (now - visibleSinceRef.current),
          optionSwitches: previous.optionSwitches + (changed ? 1 : 0),
        },
      };
      visibleSinceRef.current = now;
      setAnswers(answersRef.current);
    },
    [question]
  );

  const goTo = (index: number) => {
    if (question) {
      updateCurrent();
      void save(question.id);
    }
    setCurrentIndex(index);
  };

  const select = (optionId: string) => {
    if (!question || answers[question.id].selectedOption === optionId) return;
    updateCurrent(optionId);
    void save(question.id);
  };

  const submit = useCallback(async () => {
    if (!attempt || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg('');
    setConfirmUnansweredOpen(false);
    updateCurrent();

    try {
      const result = await api.submitAttempt(attempt.id, Object.values(answersRef.current));
      allowCleanExit();
      await refresh().catch(() => undefined); // a página de resultado recarrega se precisar
      navigate(`/prova/${result.examId}/resultado`, { replace: true });
    } catch (error) {
      setErrorMsg(`A prova ainda não foi entregue. ${errorMessage(error)}`);
      submittingRef.current = false;
      setBusy(false);
    }
  }, [allowCleanExit, attempt, navigate, refresh, updateCurrent]);

  const isRunning = attempt?.status === 'em_andamento';
  useEffect(() => {
    syncExamMeta({
      attemptId: attempt?.id ?? null,
      examTitle: attempt?.title ?? 'Ambiente de Prova',
      answeredCount,
      totalQuestions: total,
      examKind: attempt?.kind ?? 'orientativa',
      isRunning: Boolean(isRunning),
      // Usa o relógio do servidor: mudar a hora do computador não altera o prazo.
      deadlineMs:
        isRunning && attempt?.deadlineAt
          ? receivedAtRef.current + Date.parse(attempt.deadlineAt) - Date.parse(attempt.serverNow)
          : null,
    });
  }, [attempt, answeredCount, isRunning, syncExamMeta, total]);

  useEffect(() => {
    if (isRunning && remainingSeconds === 0) void submit();
  }, [isRunning, remainingSeconds, submit]);

  const start = async () => {
    if (!attempt) return;
    setBusy(true);
    try {
      receive(await api.startAttempt(attempt.id));
    } catch (error) {
      setErrorMsg(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    allowCleanExit();
    navigate(student.diagnosticCompleted ? '/provas' : '/onboarding', { replace: true });
  };

  const failure = attempt?.status === 'falhou' ? attempt.errorMessage : !attempt && errorMsg;
  if (failure) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center rounded-3xl border border-red-200 bg-red-50 px-6 py-14 text-center">
        <AlertCircle className="h-8 w-8 text-red-600" />
        <h2 className="mt-4 text-lg font-bold text-red-950">Não foi possível abrir a prova</h2>
        <p className="mt-2 max-w-md text-xs text-red-800">{failure}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => void open()}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Tentar novamente
          </button>
          <button
            type="button"
            onClick={leave}
            className="rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            Voltar
          </button>
        </div>
      </div>
    );
  }

  if (!attempt || isPreparing) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-6 py-16 text-center shadow-xs">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--accent)]" />
        <h2 className="font-editorial mt-5 text-2xl text-[var(--ink-primary)]">
          {isPreparing ? 'Elaborando e conferindo questões' : 'Abrindo sua prova'}
        </h2>
        {isPreparing && (
          <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
            Cada questão nova é resolvida uma segunda vez, sem ver o gabarito, antes de entrar na
            prova. Isso pode levar alguns minutos. O cronômetro ainda não começou.
          </p>
        )}
      </div>
    );
  }

  if (attempt.status === 'pronta') {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center shadow-xs">
        <h2 className="font-editorial text-2xl text-[var(--ink-primary)]">{attempt.title}</h2>
        <p className="mt-3 text-sm text-[var(--ink-secondary)]">
          {attempt.questionCount} questões em {attempt.durationMinutes} minutos. O tempo começa ao
          clicar em iniciar e não pausa se você fechar a página.
        </p>
        {attempt.penaltyFactor > 0 && (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Regra {attempt.board}: cada resposta errada anula uma certa. Na dúvida, você pode deixar
            em branco.
          </p>
        )}
        {errorMsg && <p className="mt-3 text-xs text-red-700">{errorMsg}</p>}
        <button
          type="button"
          disabled={busy}
          onClick={() => void start()}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          <Play className="h-4 w-4" />
          Iniciar prova
        </button>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center">
        <p className="text-sm text-[var(--ink-primary)]">Esta prova já foi encerrada.</p>
        <button type="button" onClick={leave} className="mt-4 text-xs font-semibold text-[var(--accent)]">
          Voltar
        </button>
      </div>
    );
  }

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {attempt.questions.map((q, idx) => (
            <button
              key={q.id}
              type="button"
              aria-label={`Ir para a questão ${idx + 1}`}
              onClick={() => goTo(idx)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold transition ${
                idx === currentIndex
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : answers[q.id].selectedOption
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        {unstable ? (
          <span role="status" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700">
            <WifiOff className="h-3.5 w-3.5" />
            Sem conexão: tentando salvar de novo
          </span>
        ) : (
          <span role="status" className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
            {hasUnsaved ? 'Salvando…' : 'Respostas salvas'} • gabarito ao finalizar
          </span>
        )}
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {errorMsg}
        </p>
      )}

      <article className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)]">
              Questão {currentIndex + 1} de {total}
            </span>
            <span className="text-xs font-semibold text-[var(--ink-primary)]">{question.subject}</span>
            <span className="text-xs text-[var(--ink-muted)]">• {question.topic}</span>
          </div>
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
            Banca {attempt.board}
          </span>
        </div>

        <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-[var(--ink-primary)] sm:text-base">
          {question.statement}
        </p>

        <div className="mt-6 space-y-2.5">
          {question.options.map((option) => {
            const isSelected = answers[question.id].selectedOption === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => select(option.id)}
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentIndex === 0}
          onClick={() => goTo(currentIndex - 1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Questão Anterior
        </button>

        <div className="flex items-center gap-2.5">
          {currentIndex < total - 1 && (
            <button
              type="button"
              onClick={() => goTo(currentIndex + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-border)]/40"
            >
              Próxima Questão
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (answeredCount < total ? setConfirmUnansweredOpen(true) : void submit())}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Flag className="h-3.5 w-3.5" />
            {busy ? 'Entregando…' : 'Finalizar Prova'}
          </button>
        </div>
      </div>

      {confirmUnansweredOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="animate-fade-slide w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-white p-6 shadow-xl">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" />
              <h2 id="confirm-title" className="text-base font-bold text-[var(--ink-primary)]">
                Entregar prova com itens em branco?
              </h2>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Você respondeu{' '}
              <strong>
                {answeredCount} de {total}
              </strong>{' '}
              questões. Itens em branco não somam nem descontam pontos.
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
                onClick={() => void submit()}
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
