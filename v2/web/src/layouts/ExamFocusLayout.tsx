import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Outlet, useBlocker, useNavigate } from 'react-router-dom';
import { Clock, LogOut, ShieldCheck } from 'lucide-react';
import { useStudentSession } from '../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../mocks/areas.ts';
import { AbandonExamModal } from '../components/mvp/AbandonExamModal.tsx';
import { api, ApiError, errorMessage } from '../services/api.ts';
import type { ExamKind } from '../types/mvp.ts';

export interface ActiveExamMeta {
  attemptId: string | null;
  examTitle: string;
  answeredCount: number;
  totalQuestions: number;
  examKind: ExamKind;
  isRunning: boolean;
  /** Fim da prova na escala de `performance.now()`. */
  deadlineMs: number | null;
}

interface ExamFocusContextValue {
  syncExamMeta: (meta: ActiveExamMeta) => void;
  allowCleanExit: () => void;
  remainingSeconds: number | null;
}

const ExamFocusContext = createContext<ExamFocusContextValue | null>(null);

export function useExamFocus(): ExamFocusContextValue {
  const ctx = useContext(ExamFocusContext);
  if (!ctx) {
    throw new Error('useExamFocus deve ser usado dentro de ExamFocusLayout');
  }
  return ctx;
}

/**
 * LAYOUT 3 — ExamFocusLayout (Modo Prova Blindado)
 * - ZERO Top Navbar e ZERO Chat Flutuante.
 * - Intercepta tentativas de saída (botão "Abandonar", botão Voltar ou navegação interna)
 *   e dispara o Modal Severo de Penalidade.
 */
export function ExamFocusLayout() {
  const { student, refresh } = useStudentSession();
  const navigate = useNavigate();

  const [examMeta, setExamMeta] = useState<ActiveExamMeta>({
    attemptId: null,
    examTitle: 'Ambiente de Prova',
    answeredCount: 0,
    totalQuestions: 0,
    examKind: 'orientativa',
    isRunning: false,
    deadlineMs: null,
  });

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [manualAbandonModalOpen, setManualAbandonModalOpen] = useState(false);
  const [abandonError, setAbandonError] = useState('');

  // Ref para permitir saída limpa imediatamente ao finalizar a prova sem acionar o blocker
  const cleanExitRef = useRef(false);

  // Contagem regressiva a partir do prazo definido pelo servidor
  useEffect(() => {
    const { deadlineMs } = examMeta;
    if (deadlineMs === null) {
      setRemainingSeconds(null);
      return;
    }
    const tick = () =>
      setRemainingSeconds(Math.max(0, Math.ceil((deadlineMs - performance.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [examMeta.deadlineMs]);

  // Bloqueio nativo do React Router para navegação interna / botão Voltar
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (cleanExitRef.current || !examMeta.isRunning) return false;
    return currentLocation.pathname !== nextLocation.pathname;
  });

  const syncExamMeta = useCallback((meta: ActiveExamMeta) => {
    setExamMeta(meta);
  }, []);

  const allowCleanExit = useCallback(() => {
    cleanExitRef.current = true;
  }, []);

  const isModalOpen = manualAbandonModalOpen || blocker.state === 'blocked';

  const handleStayInExam = () => {
    setManualAbandonModalOpen(false);
    if (blocker.state === 'blocked') {
      blocker.reset();
    }
  };

  const handleConfirmAbandon = async () => {
    const wasRunning = examMeta.isRunning;
    let penalized = false;
    if (examMeta.attemptId) {
      try {
        const { penaltyPoints } = await api.abandonAttempt(examMeta.attemptId);
        penalized = penaltyPoints > 0;
        await refresh().catch(() => undefined);
      } catch (error) {
        // Prova que já terminou (409) pode ser fechada; outros erros precisam de nova tentativa.
        if (wasRunning && !(error instanceof ApiError && error.status === 409)) {
          setAbandonError(`Não foi possível sair agora. ${errorMessage(error)}`);
          return;
        }
      }
    }

    cleanExitRef.current = true;
    setManualAbandonModalOpen(false);

    if (blocker.state === 'blocked') {
      blocker.proceed();
    } else if (!student.diagnosticCompleted) {
      navigate('/onboarding', { replace: true });
    } else {
      navigate(penalized ? '/evolucao?penalidade=registrada' : '/provas', { replace: true });
    }
  };

  const formatClock = (totalSec: number) => {
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const areaMeta = AREA_CATALOG[student.area];

  const contextValue = useMemo(
    () => ({ syncExamMeta, allowCleanExit, remainingSeconds }),
    [syncExamMeta, allowCleanExit, remainingSeconds]
  );

  return (
    <ExamFocusContext.Provider value={contextValue}>
      <div className="min-h-screen bg-[var(--surface-bg)] text-[var(--ink-primary)]">
        {/* Barra minimalista blindada (SEM menus de navegação, SEM chat) */}
        <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                  {examMeta.examTitle}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Modo Foco • {areaMeta.shortName} • Gabarito ao finalizar
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <div className="hidden items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] sm:flex">
                <span>
                  {examMeta.answeredCount}/{examMeta.totalQuestions} respondidas
                </span>
              </div>

              {remainingSeconds !== null && (
                <div
                  title="Tempo restante"
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold ${
                    remainingSeconds <= 300
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-primary)]'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {formatClock(remainingSeconds)}
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  examMeta.isRunning ? setManualAbandonModalOpen(true) : void handleConfirmAbandon()
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-600 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                {examMeta.isRunning ? 'Abandonar' : 'Sair'}
              </button>
            </div>
          </div>
        </header>

        {/* Área isolada de resolução */}
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <Outlet />
        </main>

        {/* Modal de Abandono (Severo para Avaliativa Real / Suave para Orientativa) */}
        <AbandonExamModal
          isOpen={isModalOpen}
          examTitle={examMeta.examTitle}
          answeredCount={examMeta.answeredCount}
          totalQuestions={examMeta.totalQuestions}
          examKind={examMeta.examKind}
          error={abandonError}
          onCancel={handleStayInExam}
          onConfirmAbandon={() => void handleConfirmAbandon()}
        />
      </div>
    </ExamFocusContext.Provider>
  );
}
