import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, RefreshCcw, Wrench } from 'lucide-react';
import type { ErrorNotebookEntry } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';

function masteredKey(userId?: string): string {
  return `1conc_errors_mastered_${userId || 'anon'}`;
}

function loadMasteredMap(userId?: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(masteredKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/**
 * Rota /caderno-de-erros — 100% alimentado pelos erros reais das provas do aluno.
 */
export function ErrorNotebookPage() {
  const { student } = useStudentSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];

  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') ?? 'Todos');
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>(() =>
    loadMasteredMap(student.userId)
  );

  const toggleMastered = (entryId: string) => {
    setMasteredIds((prev) => {
      const next = { ...prev, [entryId]: !prev[entryId] };
      try {
        localStorage.setItem(masteredKey(student.userId), JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const realErrors = useMemo<ErrorNotebookEntry[]>(() => {
    return Object.values(student.examResults)
      .filter((res) => res.area === student.area)
      .flatMap((res) =>
        res.wrongDiagnoses.map((diag) => ({
          id: `live-${res.examId}-${diag.questionId}`,
          area: res.area,
          subject: diag.subject,
          topic: diag.topic,
          board: res.board,
          errorType: 'Lacuna Conceitual',
          status: 'Crítico' as const,
          lastMissedAt: `Prova (${res.completedAt})`,
          questionExcerpt: diag.statementExcerpt,
          correctionGuide: diag.howToFix,
          nextReviewLabel: 'Revisar hoje',
        }))
      );
  }, [student.area, student.examResults]);

  const filteredErrors = useMemo(() => {
    return realErrors
      .map((entry) => ({
        ...entry,
        status: masteredIds[entry.id] ? ('Dominado' as const) : entry.status,
      }))
      .filter((entry) => (statusFilter === 'Todos' ? true : entry.status === statusFilter));
  }, [realErrors, masteredIds, statusFilter]);

  const handleFilter = (next: string) => {
    setStatusFilter(next);
    if (next === 'Todos') setSearchParams({});
    else setSearchParams({ status: next });
  };

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Caderno de Erros • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Lacunas Mapeadas & Revisão
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Cada erro nas suas provas aparece aqui automaticamente para você revisar e dominar.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['Todos', 'Crítico', 'Dominado'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => handleFilter(status)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                statusFilter === status
                  ? 'bg-[var(--accent)] text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {filteredErrors.length === 0 ? (
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              {realErrors.length === 0
                ? 'Você ainda não tem erros registrados.'
                : 'Nenhuma lacuna encontrada para este filtro.'}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {realErrors.length === 0
                ? 'Finalize um treino ou simulado para mapear automaticamente os pontos que merecem revisão.'
                : 'Troque o filtro acima para visualizar os demais registros.'}
            </p>
            {realErrors.length === 0 && (
              <Link
                to="/provas"
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Ir para Provas
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        ) : (
          filteredErrors.map((entry) => {
            const isMastered = entry.status === 'Dominado';

            return (
              <article
                key={entry.id}
                className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        entry.status === 'Dominado'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {isMastered ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertCircle className="h-3 w-3" />
                      )}
                      {entry.status}
                    </span>
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      {entry.subject}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">• {entry.topic}</span>
                  </div>

                  <span className="text-[11px] text-[var(--ink-muted)]">
                    Banca {entry.board} • {entry.lastMissedAt}
                  </span>
                </div>

                <p className="mt-3 text-sm text-[var(--ink-secondary)]">
                  “{entry.questionExcerpt}”
                </p>

                <div className="mt-4 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/60 p-4">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--accent-ink)] uppercase">
                    <Wrench className="h-3.5 w-3.5" />
                    Como corrigir
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                    {entry.correctionGuide}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--ink-muted)]">
                    Revisão: <strong>{entry.nextReviewLabel}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleMastered(entry.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      isMastered
                        ? 'border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                        : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                    }`}
                  >
                    {isMastered ? (
                      <>
                        <RefreshCcw className="h-3.5 w-3.5" />
                        Reabrir lacuna
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Marcar como revisada
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
