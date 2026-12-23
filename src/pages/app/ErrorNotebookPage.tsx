import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, RefreshCcw, Wrench } from 'lucide-react';
import type { ErrorNotebookEntry } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getErrorNotebookByArea } from '../../mocks/studyHub.ts';

/**
 * Rota /caderno-de-erros — Caderno de Erros & Revisão de Lacunas
 * Consolida automaticamente os erros mockados da área + novas lacunas geradas
 * nos simulados e diagnósticos finalizados pelo aluno.
 */
export function ErrorNotebookPage() {
  const { student } = useStudentSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];

  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') ?? 'Todos');
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});

  // Junta os erros base da área com erros recentes vindos das provas concluídas
  const combinedErrors = useMemo<ErrorNotebookEntry[]>(() => {
    const base = getErrorNotebookByArea(student.area);
    const dynamicFromResults: ErrorNotebookEntry[] = Object.values(student.examResults)
      .filter((res) => res.area === student.area)
      .flatMap((res) =>
        res.wrongDiagnoses.map((diag) => ({
          id: `live-${res.examId}-${diag.questionId}`,
          area: res.area,
          subject: diag.subject,
          topic: diag.topic,
          board: res.board,
          errorType: 'Lacuna Conceitual',
          status: 'Crítico',
          lastMissedAt: `Prova (${res.completedAt})`,
          questionExcerpt: diag.statementExcerpt,
          correctionGuide: diag.howToFix,
          nextReviewLabel: 'Revisar hoje',
        }))
      );

    return [...dynamicFromResults, ...base];
  }, [student.area, student.examResults]);

  const filteredErrors = useMemo(() => {
    return combinedErrors
      .map((entry) => ({
        ...entry,
        status: masteredIds[entry.id] ? ('Dominado' as const) : entry.status,
      }))
      .filter((entry) => (statusFilter === 'Todos' ? true : entry.status === statusFilter));
  }, [combinedErrors, masteredIds, statusFilter]);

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
            Lacunas Mapeadas & Plano de Correção
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Cada erro cometido nas provas blindadas é adicionado automaticamente aqui para revisão
            direcionada.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['Todos', 'Crítico', 'Em Revisão', 'Dominado'].map((status) => (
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
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center text-sm text-[var(--ink-secondary)]">
            Nenhuma lacuna encontrada para este filtro em {areaMeta.shortName}.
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
                        entry.status === 'Crítico'
                          ? 'bg-red-50 text-red-700'
                          : entry.status === 'Dominado'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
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
                    Como corrigir esta lacuna ({entry.errorType})
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                    {entry.correctionGuide}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--ink-muted)]">
                    Agenda de revisão: <strong>{entry.nextReviewLabel}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setMasteredIds((prev) => ({
                        ...prev,
                        [entry.id]: !prev[entry.id],
                      }))
                    }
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
