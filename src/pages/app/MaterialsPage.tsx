import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Library,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  countSubjectTopics,
  getBookSubjectsForArea,
  type BookGroup,
  type BookLevel,
  type StudyBookSubject,
  type StudyBookTopic,
} from '../../mocks/studyBook.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import {
  fetchOpenLibraryEntries,
  filterOpenLibraryForArea,
  type OpenLibraryEntry,
} from '../../services/openLibraryService.ts';

function readProgressKey(userId?: string): string {
  return `1conc_studybook_done_${userId || 'anon'}`;
}

function loadCompletedTopics(userId?: string): string[] {
  try {
    const raw = localStorage.getItem(readProgressKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

const LEVEL_STYLES: Record<BookLevel, string> = {
  Iniciante: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Intermediário: 'bg-amber-50 text-amber-700 border-amber-200',
  Avançado: 'bg-violet-50 text-violet-700 border-violet-200',
};

/**
 * Rota /materiais — Livro de Estudos interativo:
 * 1) Matérias (Base/Ensino Médio + Específicas da área) com busca instantânea
 * 2) Capítulos & conteúdos da matéria selecionada
 * 3) Leitor limpo com progresso salvo por aluno e navegação Anterior / Próximo
 */
export function MaterialsPage() {
  const { student } = useStudentSession();
  const areaMeta = AREA_CATALOG[student.area];

  const subjects = useMemo(() => getBookSubjectsForArea(student.area), [student.area]);

  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'todas' | BookGroup>('todas');
  const [levelFilter, setLevelFilter] = useState<'todos' | BookLevel>('todos');
  const [activeTab, setActiveTab] = useState<'livro' | 'biblioteca'>('livro');

  const [libraryItems, setLibraryItems] = useState<OpenLibraryEntry[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'biblioteca' || libraryItems.length > 0) return;
    setLibraryLoading(true);
    void fetchOpenLibraryEntries(false)
      .then((entries) => {
        setLibraryItems(entries);
      })
      .catch(() => {
        setLibraryItems([]);
      })
      .finally(() => {
        setLibraryLoading(false);
      });
  }, [activeTab, libraryItems.length]);

  const filteredLibraryItems = useMemo(() => {
    const byArea = filterOpenLibraryForArea(libraryItems, student.area);
    const q = query.trim().toLowerCase();
    if (!q) return byArea;
    return byArea.filter((item) =>
      `${item.subjectTag} ${item.topicTag} ${item.sourceReference} ${item.contentExcerpt}`
        .toLowerCase()
        .includes(q)
    );
  }, [libraryItems, query, student.area]);

  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    loadCompletedTopics(student.userId)
  );

  const toggleTopicCompleted = (topicId: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(topicId)
        ? prev.filter((id) => id !== topicId)
        : [...prev, topicId];
      try {
        localStorage.setItem(readProgressKey(student.userId), JSON.stringify(next));
      } catch {
        // Ignora caso localStorage esteja cheio
      }
      return next;
    });
  };

  const selectedSubject: StudyBookSubject | null = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [selectedSubjectId, subjects]
  );

  // Lista linear de tópicos dentro da matéria aberta (para Anterior / Próximo)
  const flatTopicsInSubject = useMemo(() => {
    if (!selectedSubject) return [];
    return selectedSubject.chapters.flatMap((chapter) =>
      chapter.topics.map((topic) => ({ chapterTitle: chapter.title, topic }))
    );
  }, [selectedSubject]);

  const activeEntryIndex = flatTopicsInSubject.findIndex(
    (entry) => entry.topic.id === selectedTopicId
  );
  const activeEntry = activeEntryIndex >= 0 ? flatTopicsInSubject[activeEntryIndex] : null;

  // Busca global instantânea por matéria, capítulo, tópico ou palavra-chave
  const trimmedQuery = query.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    const results: Array<{
      subject: StudyBookSubject;
      chapterTitle: string;
      topic: StudyBookTopic;
    }> = [];

    for (const subject of subjects) {
      for (const chapter of subject.chapters) {
        for (const topic of chapter.topics) {
          if (levelFilter !== 'todos' && topic.level !== levelFilter) continue;
          if (groupFilter !== 'todas' && subject.group !== groupFilter) continue;
          const haystack = [
            subject.name,
            chapter.title,
            topic.title,
            topic.summary,
            ...topic.keyPoints,
          ]
            .join(' ')
            .toLowerCase();
          if (haystack.includes(trimmedQuery)) {
            results.push({ subject, chapterTitle: chapter.title, topic });
          }
        }
      }
    }
    return results;
  }, [groupFilter, levelFilter, subjects, trimmedQuery]);

  // Matérias filtradas na estante inicial
  const visibleSubjects = useMemo(() => {
    return subjects.filter((s) => {
      if (groupFilter !== 'todas' && s.group !== groupFilter) return false;
      if (levelFilter === 'todos') return true;
      return s.chapters.some((ch) => ch.topics.some((t) => t.level === levelFilter));
    });
  }, [groupFilter, levelFilter, subjects]);

  const totalTopicsAll = useMemo(
    () => subjects.reduce((sum, s) => sum + countSubjectTopics(s), 0),
    [subjects]
  );
  const totalDoneAll = useMemo(
    () =>
      subjects.reduce(
        (sum, s) =>
          sum +
          s.chapters.reduce(
            (cSum, ch) =>
              cSum + ch.topics.filter((t) => completedIds.includes(t.id)).length,
            0
          ),
        0
      ),
    [completedIds, subjects]
  );

  const openTopic = (subjectId: string, topicId: string) => {
    setSelectedSubjectId(subjectId);
    setSelectedTopicId(topicId);
    setQuery('');
  };

  const resetToShelf = () => {
    setSelectedSubjectId(null);
    setSelectedTopicId(null);
  };

  return (
    <div className="animate-fade-slide space-y-6">
      {/* Cabeçalho + busca */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Livro de Estudos • {areaMeta.shortName}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            {activeEntry
              ? activeEntry.topic.title
              : selectedSubject
                ? selectedSubject.name
                : 'Escolha uma matéria para abrir'}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {activeEntry
              ? `${selectedSubject?.name} • ${activeEntry.chapterTitle}`
              : selectedSubject
                ? selectedSubject.tagline
                : `Da base do ensino médio até os temas avançados da sua área. ${totalDoneAll}/${totalTopicsAll} conteúdos concluídos.`}
          </p>
        </div>

        {/* Barra de busca compacta */}
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar matéria ou tema..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] py-2.5 pl-10 pr-9 text-xs text-[var(--ink-primary)] transition focus:border-[var(--accent)] focus:outline-none focus:ring-4 focus:ring-[var(--accent-ring)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Abas: Livro de Estudos vs Biblioteca Aberta (Fontes Oficiais & Domínio Público) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('livro')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'livro'
              ? 'bg-[var(--accent)] text-white'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Livro de Estudos
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('biblioteca')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'biblioteca'
              ? 'bg-[var(--accent)] text-white'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <Library className="h-3.5 w-3.5" />
          Biblioteca Aberta (Livros & Leis Livres)
        </button>
      </div>

      {activeTab === 'biblioteca' ? (
        <section className="space-y-4">
          <p className="text-xs text-[var(--ink-secondary)]">
            Acervo vivo carregado do banco com fontes oficiais e licenças abertas (Domínio Público /
            MEC, OBMEP, OpenStax CC BY 4.0, Planalto, Senado Federal, IETF RFC, OWASP e PostgreSQL).
          </p>

          {libraryLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-10 text-sm text-[var(--ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              Carregando Biblioteca Aberta...
            </div>
          ) : filteredLibraryItems.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-10 text-center text-sm text-[var(--ink-muted)]">
              Nenhum material encontrado para essa busca.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredLibraryItems.map((entry) => (
                <article
                  key={entry.id}
                  className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
                        {entry.subjectTag}
                      </span>
                      {entry.normCode && (
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          {entry.normCode}
                        </span>
                      )}
                    </div>

                    <h2 className="mt-3 text-base font-semibold text-[var(--ink-primary)]">
                      {entry.topicTag}
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {entry.contentExcerpt}
                    </p>
                  </div>

                  <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-[11px] font-medium text-[var(--ink-muted)]">
                    Fonte aberta: {entry.sourceReference}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
      <>
      {/* Trilha de navegação (breadcrumb) */}
      {(selectedSubject || activeEntry) && !trimmedQuery && (
        <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-muted)]">
          <button
            type="button"
            onClick={resetToShelf}
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Todas as matérias
          </button>
          {selectedSubject && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <button
                type="button"
                onClick={() => setSelectedTopicId(null)}
                className={
                  activeEntry
                    ? 'font-medium text-[var(--accent)] hover:underline'
                    : 'font-semibold text-[var(--ink-primary)]'
                }
              >
                {selectedSubject.name}
              </button>
            </>
          )}
          {activeEntry && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-semibold text-[var(--ink-primary)]">
                {activeEntry.topic.title}
              </span>
            </>
          )}
        </nav>
      )}

      {/* Filtros (apenas na estante ou busca) */}
      {(!selectedSubject || trimmedQuery) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'base', label: 'Base & Ensino Médio' },
                { id: 'especifica', label: `Avançadas (${areaMeta.shortName})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGroupFilter(opt.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  groupFilter === opt.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['todos', 'Iniciante', 'Intermediário', 'Avançado'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  levelFilter === lvl
                    ? 'bg-[var(--ink-primary)] text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {lvl === 'todos' ? 'Todos os níveis' : lvl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MODO BUSCA */}
      {trimmedQuery ? (
        <section className="space-y-3">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {searchResults.length}{' '}
            {searchResults.length === 1 ? 'conteúdo encontrado' : 'conteúdos encontrados'} para “
            {query}”
          </p>

          {searchResults.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                Nenhum tema encontrado com esse termo.
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Tente buscar por palavras como “crase”, “fração”, “porcentagem”, “lógica” ou “redes”.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {searchResults.map(({ subject, chapterTitle, topic }) => {
                const isDone = completedIds.includes(topic.id);
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => openTopic(subject.id, topic.id)}
                    className="flex flex-col items-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 text-left transition hover:border-[var(--accent)] hover:shadow-sm"
                  >
                    <div className="flex w-full items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[var(--accent)]">
                        {subject.name} • {chapterTitle}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${LEVEL_STYLES[topic.level]}`}
                      >
                        {topic.level}
                      </span>
                    </div>
                    <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)]">
                      {isDone && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                      {topic.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {topic.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : activeEntry && selectedSubject ? (
        /* NÍVEL 3 — LEITOR LIMPO DO CONTEÚDO */
        <article className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${LEVEL_STYLES[activeEntry.topic.level]}`}
              >
                {activeEntry.topic.level}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                <Clock className="h-3.5 w-3.5" />
                {activeEntry.topic.readTime}
              </span>
            </div>

            <button
              type="button"
              onClick={() => toggleTopicCompleted(activeEntry.topic.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                completedIds.includes(activeEntry.topic.id)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] text-[var(--ink-primary)] hover:border-[var(--accent)]'
              }`}
            >
              {completedIds.includes(activeEntry.topic.id) ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Estudado
                </>
              ) : (
                <>
                  <Circle className="h-3.5 w-3.5" />
                  Marcar como estudado
                </>
              )}
            </button>
          </div>

          <p className="text-base leading-relaxed text-[var(--ink-primary)]">
            {activeEntry.topic.summary}
          </p>

          <div className="space-y-3">
            <h2 className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Pontos essenciais
            </h2>
            <ul className="space-y-2.5">
              {activeEntry.topic.keyPoints.map((point, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-secondary)]"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11px] font-bold text-[var(--accent-ink)]">
                    {idx + 1}
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4 text-xs leading-relaxed text-[var(--ink-secondary)]">
            <p className="flex items-center gap-1.5 font-semibold text-[var(--accent-ink)]">
              <Sparkles className="h-3.5 w-3.5" />
              Dica rápida
            </p>
            <p className="mt-1">{activeEntry.topic.studyTip}</p>
          </div>

          {/* Navegação Anterior / Próximo */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
            <button
              type="button"
              disabled={activeEntryIndex <= 0}
              onClick={() => {
                if (activeEntryIndex > 0) {
                  setSelectedTopicId(flatTopicsInSubject[activeEntryIndex - 1].topic.id);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Anterior
            </button>

            <button
              type="button"
              onClick={() => setSelectedTopicId(null)}
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Ver capítulos de {selectedSubject.name}
            </button>

            <button
              type="button"
              disabled={activeEntryIndex >= flatTopicsInSubject.length - 1}
              onClick={() => {
                if (activeEntryIndex < flatTopicsInSubject.length - 1) {
                  setSelectedTopicId(flatTopicsInSubject[activeEntryIndex + 1].topic.id);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Próximo
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </article>
      ) : selectedSubject ? (
        /* NÍVEL 2 — CAPÍTULOS E CONTEÚDOS DA MATÉRIA */
        <section className="space-y-6">
          <button
            type="button"
            onClick={resetToShelf}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--accent)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para todas as matérias
          </button>

          {selectedSubject.chapters.map((chapter, chapterIdx) => (
            <div key={chapter.id} className="space-y-3">
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                Capítulo {chapterIdx + 1} — {chapter.title}
              </h2>

              <div className="grid gap-4 md:grid-cols-2">
                {chapter.topics.map((topic) => {
                  const isDone = completedIds.includes(topic.id);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setSelectedTopicId(topic.id)}
                      className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 text-left transition hover:border-[var(--accent)] hover:shadow-md hover:shadow-black/4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-semibold ${LEVEL_STYLES[topic.level]}`}
                          >
                            {topic.level}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                            <Clock className="h-3 w-3" />
                            {topic.readTime}
                          </span>
                        </div>

                        <h3 className="mt-3 text-base font-semibold text-[var(--ink-primary)]">
                          {topic.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {topic.summary}
                        </p>
                      </div>

                      <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs font-semibold">
                        <span
                          className={
                            isDone
                              ? 'inline-flex items-center gap-1 text-emerald-700'
                              : 'text-[var(--ink-muted)]'
                          }
                        >
                          {isDone ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Estudado
                            </>
                          ) : (
                            'Abrir conteúdo'
                          )}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--accent)]" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      ) : (
        /* NÍVEL 1 — ESTANTE DE MATÉRIAS (CARDS QUE ABREM COMO LIVRO) */
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleSubjects.map((subject) => {
            const total = countSubjectTopics(subject);
            const done = subject.chapters.reduce(
              (sum, ch) =>
                sum + ch.topics.filter((t) => completedIds.includes(t.id)).length,
              0
            );
            const progressPercent = total > 0 ? Math.round((done / total) * 100) : 0;

            return (
              <button
                key={subject.id}
                type="button"
                onClick={() => setSelectedSubjectId(subject.id)}
                className="group flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 text-left transition hover:border-[var(--accent)] hover:shadow-md hover:shadow-black/5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                      {subject.group === 'base' ? 'Base' : areaMeta.shortName}
                    </span>
                  </div>

                  <h2 className="mt-4 text-base font-bold text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                    {subject.name}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {subject.tagline}
                  </p>
                </div>

                <div className="mt-6 space-y-2 border-t border-[var(--border-subtle)] pt-4">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--ink-muted)]">
                      {subject.chapters.length}{' '}
                      {subject.chapters.length === 1 ? 'capítulo' : 'capítulos'} • {total} temas
                    </span>
                    <span className="font-semibold text-[var(--accent)]">
                      {done}/{total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      )}
      </>
      )}
    </div>
  );
}
