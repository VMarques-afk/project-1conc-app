import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, ExternalLink, Loader2, Newspaper, RefreshCw, X } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import {
  fetchLiveJournalForArea,
  type LiveJournalItem,
} from '../../services/liveCatalogService.ts';

const SECTIONS = ['Todas', 'Legislação', 'Editais & Bancas'] as const;

/**
 * Rota /jornal — 100% conectado a dados reais (alertas legislativos + editais do Supabase).
 * Checagem automática a cada 4 horas — só atualiza a edição quando existem novidades relevantes.
 */
export function AreaJournalPage() {
  const { student } = useStudentSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];

  const initialSectionParam = searchParams.get('secao') ?? 'Todas';
  const matchedSection =
    SECTIONS.find((sec) => sec.toLowerCase().includes(initialSectionParam.toLowerCase())) ??
    'Todas';

  const [activeSection, setActiveSection] = useState<string>(matchedSection);
  const [items, setItems] = useState<LiveJournalItem[]>([]);
  const [lastCheckedAtMs, setLastCheckedAtMs] = useState<number | null>(null);
  const [lastUpdatedAtMs, setLastUpdatedAtMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedArticle, setSelectedArticle] = useState<LiveJournalItem | null>(null);

  const loadJournal = async (forceCheck = false) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const result = await fetchLiveJournalForArea(student.area, forceCheck);
      setItems(result.items);
      setLastCheckedAtMs(result.lastCheckedAtMs);
      setLastUpdatedAtMs(result.lastUpdatedAtMs);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar as atualizações agora.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadJournal(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.area]);

  const filteredArticles = useMemo(() => {
    if (activeSection === 'Todas') return items;
    return items.filter((article) => article.section === activeSection);
  }, [activeSection, items]);

  const leadArticle = filteredArticles[0] ?? null;
  const secondaryArticles = filteredArticles.slice(1);

  const todayFormatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const formatTime = (ms: number | null) =>
    ms
      ? new Date(ms).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

  const handleSelectSection = (section: string) => {
    setActiveSection(section);
    if (section === 'Todas') setSearchParams({});
    else setSearchParams({ secao: section });
  };

  return (
    <div className="animate-fade-slide space-y-8">
      {/* Cabeçalho Editorial */}
      <header className="border-y-2 border-[var(--ink-primary)]/15 py-6 text-center">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3 text-[11px] font-medium text-[var(--ink-muted)]">
          <span className="capitalize">{todayFormatted}</span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
              <Newspaper className="h-3.5 w-3.5" />
              Atualizações de {areaMeta.name}
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadJournal(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-0.5 font-semibold text-[var(--ink-secondary)] hover:border-[var(--accent)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Checar novidades
            </button>
          </div>
        </div>

        <h1 className="font-editorial mt-5 text-4xl tracking-tight text-[var(--ink-primary)] sm:text-5xl">
          {areaMeta.journalTitle}
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          Mudanças de leis, decisões e editais relevantes para a sua área — checado a cada 4 horas
          e atualizado apenas quando há novidade.
        </p>
        {lastCheckedAtMs && (
          <p className="mt-2 text-[11px] text-[var(--ink-muted)]">
            Última checagem: {formatTime(lastCheckedAtMs)}
            {lastUpdatedAtMs ? ` • Última novidade registrada: ${formatTime(lastUpdatedAtMs)}` : ''}
          </p>
        )}

        {/* Abas de Seção */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {SECTIONS.map((section) => (
            <button
              key={section}
              type="button"
              onClick={() => handleSelectSection(section)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                activeSection === section
                  ? 'bg-[var(--accent)] text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
              }`}
            >
              {section}
            </button>
          ))}
        </div>
      </header>

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-12 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          Buscando atualizações recentes...
        </div>
      ) : errorMsg ? (
        <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {errorMsg}
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            Nenhuma novidade relevante registrada para {areaMeta.name} no momento.
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            O sistema verifica novas leis e editais a cada 4 horas automaticamente.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Manchete principal */}
          {leadArticle && (
            <article className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-7 shadow-xs transition hover:border-[var(--accent-border)]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
                  {leadArticle.section}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                  <Clock className="h-3.5 w-3.5" />
                  {formatTime(leadArticle.publishedAtMs)}
                </span>
              </div>

              <h2 className="font-editorial mt-3 text-3xl text-[var(--ink-primary)]">
                {leadArticle.title}
              </h2>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ink-secondary)]">
                {leadArticle.summary}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedArticle(leadArticle)}
                  className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                >
                  Ler resumo completo
                </button>
                {leadArticle.officialUrl && (
                  <a
                    href={leadArticle.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    Fonte oficial
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </article>
          )}

          {/* Demais notícias */}
          {secondaryArticles.length > 0 && (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {secondaryArticles.map((article) => (
                <article
                  key={article.id}
                  className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 transition hover:border-[var(--accent-border)] hover:shadow-md hover:shadow-black/4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-ink)]">
                        {article.section}
                      </span>
                      <span className="text-[var(--ink-muted)]">
                        {formatTime(article.publishedAtMs)}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-semibold text-[var(--ink-primary)]">
                      {article.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {article.summary}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedArticle(article)}
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      Ler detalhes
                    </button>
                    {article.officialUrl && (
                      <a
                        href={article.officialUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        Fonte
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal de leitura */}
      {selectedArticle && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setSelectedArticle(null)}
        >
          <div
            className="animate-fade-slide w-full max-w-2xl space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">
                  {selectedArticle.section}
                </span>
                <h2 className="font-editorial mt-2 text-2xl text-[var(--ink-primary)]">
                  {selectedArticle.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              {selectedArticle.summary}
            </p>

            {selectedArticle.previousRule && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 text-xs">
                <p className="font-semibold text-[var(--ink-muted)]">Como era antes</p>
                <p className="mt-1 text-[var(--ink-secondary)]">{selectedArticle.previousRule}</p>
              </div>
            )}

            <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4 text-xs">
              <p className="font-semibold text-[var(--accent-ink)]">O que vale agora</p>
              <p className="mt-1 text-[var(--ink-primary)]">{selectedArticle.newRule}</p>
            </div>

            {selectedArticle.officialUrl && (
              <div className="flex justify-end pt-2">
                <a
                  href={selectedArticle.officialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  Abrir fonte oficial
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
