import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, RefreshCcw } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { api, formatDateTime } from '../../services/api.ts';

const FILTERS = ['Todos', 'Crítico', 'Dominado'] as const;

function reviewLabel(hours: number): string {
  if (hours <= 0) return 'Revisar agora';
  return hours < 48 ? `Revisar em ${hours} h` : `Revisar em ${Math.round(hours / 24)} dias`;
}

/** Rota /caderno-de-erros — cards do motor adaptativo e erros das últimas provas. */
export function ErrorNotebookPage() {
  const { student, toggleMark } = useStudentSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, error, reload } = useApi(api.progress);
  const param = searchParams.get('status');
  const filter = FILTERS.find((f) => f === param) ?? 'Todos';

  const errors = useMemo(
    () =>
      Object.values(student.examResults)
        .filter((result) => result.area === student.area)
        .flatMap((result) =>
          result.wrongDiagnoses.map((item) => ({
            ...item,
            board: result.board,
            missedAt: result.completedAt,
            mastered: student.reviewedErrorIds.includes(item.questionId),
          }))
        )
        .sort((a, b) => b.missedAt.localeCompare(a.missedAt)),
    [student.area, student.examResults, student.reviewedErrorIds]
  );
  const visible = errors.filter((e) => filter === 'Todos' || e.mastered === (filter === 'Dominado'));
  const cards = (data?.cards ?? []).filter((card) => card.statement);

  return (
    <div className="animate-fade-slide space-y-8">
      <div>
        <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
          Caderno de Erros • {AREA_CATALOG[student.area].name}
        </p>
        <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
          Lacunas Mapeadas & Revisão
        </h1>
      </div>

      {error && <ApiErrorNotice message={error} onRetry={() => void reload()} />}

      {cards.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">Revisão espaçada</h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Escolhida pelo seu tempo, suas trocas de resposta e pela curva de esquecimento.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {cards.map((card) => (
              <details
                key={card.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4"
              >
                <summary className="cursor-pointer list-none">
                  <span className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
                      {card.badgeLabel}
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      {reviewLabel(card.hoursUntilReviewDue)}
                    </span>
                  </span>
                  <span className="mt-2 block text-xs font-semibold text-[var(--ink-primary)]">
                    {card.subjectName} • {card.topic}
                  </span>
                  <span className="mt-1.5 block whitespace-pre-line text-sm text-[var(--ink-secondary)]">
                    {card.statement}
                  </span>
                  <span className="mt-2 block text-xs font-semibold text-[var(--accent)]">
                    Ver resposta
                  </span>
                </summary>
                <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-primary)]">
                  <p className="font-semibold">{card.correctAnswer}</p>
                  {card.commentary && <p className="leading-relaxed">{card.commentary}</p>}
                  <p className="text-[var(--ink-muted)]">{card.headline}</p>
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[var(--ink-primary)]">Erros das últimas provas</h2>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setSearchParams(status === 'Todos' ? {} : { status })}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  filter === status
                    ? 'bg-[var(--accent)] text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 && (
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              {errors.length === 0
                ? 'Você ainda não tem erros registrados.'
                : 'Nenhuma lacuna encontrada para este filtro.'}
            </p>
            {errors.length === 0 && (
              <Link
                to="/provas"
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Ir para Provas
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        )}

        {visible.map((entry) => (
          <article
            key={`${entry.missedAt}-${entry.questionId}`}
            className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    entry.mastered ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {entry.mastered ? 'Dominado' : entry.errorType}
                </span>
                <span className="text-xs font-semibold text-[var(--ink-primary)]">
                  {entry.subject}
                </span>
                <span className="text-xs text-[var(--ink-muted)]">• {entry.topic}</span>
              </div>
              <span className="text-[11px] text-[var(--ink-muted)]">
                Banca {entry.board} • {formatDateTime(entry.missedAt)}
              </span>
            </div>

            <p className="mt-3 whitespace-pre-line text-sm text-[var(--ink-secondary)]">
              {entry.statement}
            </p>
            <p className="mt-3 text-xs text-[var(--ink-primary)]">
              <strong>Gabarito: {entry.correctOptionId}.</strong> {entry.commentary}
            </p>

            <button
              type="button"
              onClick={() => void toggleMark('erro', entry.questionId)}
              className={`mt-4 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                entry.mastered
                  ? 'border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                  : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
              }`}
            >
              {entry.mastered ? (
                <RefreshCcw className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {entry.mastered ? 'Reabrir lacuna' : 'Marcar como revisada'}
            </button>
          </article>
        ))}
      </section>
    </div>
  );
}
