import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Filter, ShieldCheck, X } from 'lucide-react';
import type { AreaNewsArticle } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getStrictJournalByArea } from '../../mocks/journal.ts';

const SECTIONS = ['Todas', 'Legislação', 'Bancas & Editais', 'Jurisprudência', 'Tendências da Prova'] as const;

/**
 * Rota /jornal — Jornal da Área
 * Layout estilo jornal digital limpo, filtrando notícias ESTRITAMENTE
 * pela área selecionada pelo aluno (zero conteúdo de outras áreas).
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
  const [selectedArticle, setSelectedArticle] = useState<AreaNewsArticle | null>(null);

  // Filtro estrito pela área do aluno
  const areaArticles = useMemo(() => getStrictJournalByArea(student.area), [student.area]);

  const filteredArticles = useMemo(() => {
    if (activeSection === 'Todas') return areaArticles;
    return areaArticles.filter((article) => article.section === activeSection);
  }, [activeSection, areaArticles]);

  const leadArticle = filteredArticles.find((a) => a.isLead) ?? filteredArticles[0];
  const secondaryArticles = filteredArticles.filter((a) => a.id !== leadArticle?.id);

  const todayFormatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const handleSelectSection = (section: string) => {
    setActiveSection(section);
    if (section === 'Todas') {
      setSearchParams({});
    } else {
      setSearchParams({ secao: section });
    }
  };

  return (
    <div className="animate-fade-slide space-y-8">
      {/* Cabeçalho Editorial (Masthead de Jornal Digital) */}
      <header className="border-y-2 border-[var(--ink-primary)]/15 py-6 text-center">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3 text-[11px] font-medium text-[var(--ink-muted)]">
          <span className="capitalize">{todayFormatted}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Filtro Estrito: 100% {areaMeta.name} (Zero outras áreas)
          </span>
          <span>Banca foco: {student.board}</span>
        </div>

        <h1 className="font-editorial mt-5 text-3xl tracking-tight text-[var(--ink-primary)] sm:text-5xl">
          {areaMeta.journalTitle}
        </h1>
        <p className="mt-2 text-xs tracking-[0.16em] text-[var(--ink-muted)] uppercase">
          {areaMeta.journalEditionLabel}
        </p>

        {/* Cadernos / Seções */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-[var(--border-subtle)] pt-4">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
            <Filter className="h-3 w-3" />
            Cadernos:
          </span>
          {SECTIONS.map((section) => {
            const active = activeSection === section;
            return (
              <button
                key={section}
                type="button"
                onClick={() => handleSelectSection(section)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)]'
                }`}
              >
                {section}
              </button>
            );
          })}
        </div>
      </header>

      {/* Manchete Principal + Coluna Lateral */}
      {leadArticle ? (
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Manchete de Capa */}
          <article className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-7 shadow-xs lg:col-span-7 sm:p-9">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
                {leadArticle.section}
              </span>
              <span className="font-semibold text-[var(--accent)]">
                {leadArticle.impactLevel}
              </span>
              <span className="text-[var(--ink-muted)]">• {leadArticle.publishedAt}</span>
            </div>

            <h2 className="font-editorial mt-4 text-2xl leading-snug text-[var(--ink-primary)] sm:text-3xl">
              {leadArticle.headline}
            </h2>

            <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
              {leadArticle.summary}
            </p>

            <div className="mt-5 space-y-3 border-t border-[var(--border-subtle)] pt-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {leadArticle.body.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--ink-muted)]">
              <span>Por {leadArticle.author}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {leadArticle.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </article>

          {/* Coluna Editorial Secundária */}
          <div className="space-y-4 lg:col-span-5">
            <p className="border-b border-[var(--border-subtle)] pb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Mais desta edição em {areaMeta.shortName}
            </p>

            {secondaryArticles.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 text-sm text-[var(--ink-secondary)]">
                Não há outras notas neste caderno hoje. Clique em &ldquo;Todas&rdquo; para ver a
                edição completa de {areaMeta.name}.
              </div>
            ) : (
              secondaryArticles.map((article) => (
                <article
                  key={article.id}
                  onClick={() => setSelectedArticle(article)}
                  className="group cursor-pointer rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 transition hover:border-[var(--accent-border)] hover:shadow-md hover:shadow-black/4"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[var(--accent)] uppercase">
                      {article.section}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                      <Clock className="h-3 w-3" />
                      {article.readTimeMinutes} min
                    </span>
                  </div>

                  <h3 className="font-editorial mt-2 text-lg leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                    {article.headline}
                  </h3>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {article.summary}
                  </p>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                    <span>{article.publishedAt}</span>
                    <span className="font-semibold text-[var(--accent)] group-hover:underline">
                      Ler nota completa →
                    </span>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center text-sm text-[var(--ink-secondary)]">
          Nenhuma matéria publicada neste caderno para {areaMeta.name}.
        </div>
      )}

      {/* Modal de Leitura Limpa da Nota */}
      {selectedArticle && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setSelectedArticle(null)}
        >
          <div
            className="animate-fade-slide max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-7 shadow-2xl sm:p-9"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
                  {selectedArticle.section}
                </span>
                <span className="text-[var(--ink-muted)]">{selectedArticle.publishedAt}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2 className="font-editorial mt-5 text-2xl leading-snug text-[var(--ink-primary)] sm:text-3xl">
              {selectedArticle.headline}
            </h2>
            <p className="mt-3 text-sm font-medium text-[var(--ink-secondary)]">
              {selectedArticle.summary}
            </p>
            <div className="mt-5 space-y-4 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {selectedArticle.body.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
            <div className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--ink-muted)]">
              {selectedArticle.author} • Edição exclusiva para {areaMeta.name}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
