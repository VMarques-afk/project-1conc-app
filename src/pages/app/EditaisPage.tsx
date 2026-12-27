import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ExternalLink, FileText, Landmark, Loader2, RefreshCw } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import {
  fetchLiveEditaisForArea,
  type LiveEditalItem,
} from '../../services/liveCatalogService.ts';

const STATUS_FILTERS = ['Todos', 'Aberto', 'Previsto', 'Histórico'] as const;

/**
 * Rota /editais — 100% conectado ao catálogo real no Supabase.
 * Atualização automática 1× por dia (cache local 24h para evitar consultas desnecessárias).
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

  const [editais, setEditais] = useState<LiveEditalItem[]>([]);
  const [lastCheckedAtMs, setLastCheckedAtMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadEditais = async (forceRefresh = false) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const result = await fetchLiveEditaisForArea(student.area, forceRefresh);
      setEditais(result.items);
      setLastCheckedAtMs(result.lastCheckedAtMs);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os editais agora.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEditais(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.area]);

  const filteredEditais = useMemo(() => {
    if (statusFilter === 'Todos') return editais;
    return editais.filter((item) => item.status === statusFilter);
  }, [editais, statusFilter]);

  const handleFilter = (status: string) => {
    setStatusFilter(status);
    if (status === 'Todos') setSearchParams({});
    else setSearchParams({ status });
  };

  const lastCheckedLabel = lastCheckedAtMs
    ? new Date(lastCheckedAtMs).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Editais • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Editais da Sua Área
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Concursos atualizados automaticamente 1 vez por dia.
            {lastCheckedLabel && (
              <span className="ml-1.5 text-xs text-[var(--ink-muted)]">
                (verificado em {lastCheckedLabel})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadEditais(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--accent)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {loading && editais.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-12 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          Carregando editais atualizados...
        </div>
      ) : errorMsg ? (
        <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {errorMsg}
        </div>
      ) : filteredEditais.length === 0 ? (
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            Nenhum edital encontrado para este filtro.
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Novos editais são verificados automaticamente uma vez por dia.
          </p>
        </div>
      ) : (
        <div className="grid gap-5">
          {filteredEditais.map((edital) => (
            <article
              key={edital.id}
              className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        edital.status === 'Aberto'
                          ? 'bg-emerald-50 text-emerald-700'
                          : edital.status === 'Previsto'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                            : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      {edital.status}
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      Banca {edital.board} • {edital.examYear}
                    </span>
                  </div>

                  <h2 className="flex items-center gap-2 text-lg font-semibold text-[var(--ink-primary)]">
                    <Landmark className="h-4 w-4 text-[var(--accent)]" />
                    {edital.organ}
                  </h2>
                  <p className="text-sm text-[var(--ink-secondary)]">{edital.title}</p>

                  {edital.requirementsSummary && (
                    <p className="pt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {edital.requirementsSummary}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    to={`/prova/concurso-${edital.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    Fazer prova
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {edital.sourceUrl && (
                    <a
                      href={edital.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent)] hover:text-white"
                    >
                      Fonte oficial
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {edital.keySubjects.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-4">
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
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
