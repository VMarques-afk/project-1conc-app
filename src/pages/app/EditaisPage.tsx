import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, FileText, Landmark } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getEditaisByArea } from '../../mocks/studyHub.ts';

const STATUS_FILTERS = ['Todos', 'Aberto', 'Autorizado', 'Previsto'] as const;

/**
 * Rota /editais — Radar de Editais da Área
 */
export function EditaisPage() {
  const { student } = useStudentSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];

  const initialStatus = searchParams.get('status') ?? 'Todos';
  const [statusFilter, setStatusFilter] = useState<string>(
    STATUS_FILTERS.includes(initialStatus as (typeof STATUS_FILTERS)[number])
      ? initialStatus
      : 'Todos'
  );

  const editais = useMemo(() => {
    const byArea = getEditaisByArea(student.area);
    if (statusFilter === 'Todos') return byArea;
    return byArea.filter((item) => item.status === statusFilter);
  }, [statusFilter, student.area]);

  const handleFilter = (status: string) => {
    setStatusFilter(status);
    if (status === 'Todos') setSearchParams({});
    else setSearchParams({ status });
  };

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Editais • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Radar de Editais & Cobertura
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Acompanhe concursos abertos e previstos exclusivamente para {areaMeta.shortName}.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((status) => (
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

      <div className="grid gap-5">
        {editais.map((edital) => (
          <article
            key={edital.id}
            className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      edital.status === 'Aberto'
                        ? 'bg-emerald-50 text-emerald-700'
                        : edital.status === 'Autorizado'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {edital.status}
                  </span>
                  <span className="text-xs font-medium text-[var(--ink-muted)]">
                    Banca {edital.board}
                  </span>
                </div>
                <h2 className="mt-2.5 flex items-center gap-2 text-lg font-semibold text-[var(--ink-primary)]">
                  <Landmark className="h-4 w-4 text-[var(--accent)]" />
                  {edital.organ}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">{edital.role}</p>
              </div>

              <div className="grid grid-cols-3 gap-4 rounded-2xl bg-[var(--surface-subtle)] px-4 py-3 text-xs">
                <div>
                  <p className="text-[11px] text-[var(--ink-muted)]">Vagas</p>
                  <p className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {edital.vacancies}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--ink-muted)]">Remuneração</p>
                  <p className="mt-0.5 font-semibold text-[var(--ink-primary)]">{edital.salary}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--ink-muted)]">Prova</p>
                  <p className="mt-0.5 flex items-center gap-1 font-semibold text-[var(--ink-primary)]">
                    <Calendar className="h-3 w-3 text-[var(--accent)]" />
                    {edital.examDate}
                  </p>
                </div>
              </div>
            </div>

            {/* Cobertura do edital */}
            <div className="mt-5 grid gap-4 border-t border-[var(--border-subtle)] pt-4 md:grid-cols-2 md:items-center">
              <div className="flex flex-wrap gap-1.5">
                {edital.keySubjects.map((subject) => (
                  <span
                    key={subject}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    <FileText className="h-3 w-3 text-[var(--accent)]" />
                    {subject}
                  </span>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)]">Sua cobertura estimada do edital</span>
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {edital.syllabusCoveragePercent}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)]"
                    style={{ width: `${edital.syllabusCoveragePercent}%` }}
                  />
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
