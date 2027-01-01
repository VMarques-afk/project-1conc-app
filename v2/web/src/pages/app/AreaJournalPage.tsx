import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Flame, History, Landmark, Loader2, RefreshCw, ScrollText } from 'lucide-react';
import { NewsPicture } from '../../components/journal/NewsPicture.tsx';
import { NewsReader } from '../../components/journal/NewsReader.tsx';
import { sectionLabel, shortDate } from '../../components/journal/format.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { api, errorMessage } from '../../services/api.ts';
import type { LiveJournalItem } from '../../types/mvp.ts';

type Section = LiveJournalItem['section'];

const DAY = 86_400_000;
const FEED_SIZE = 6;
const FEED_MAX = 15;
const PAST_SIZE = 7;

const FILTERS: { label: string; param: string; section: Section | null }[] = [
  { label: 'Tudo', param: '', section: null },
  { label: 'Governo e leis', param: 'Legislação', section: 'Legislação' },
  { label: 'Concursos e bancas', param: 'Bancas', section: 'Editais & Bancas' },
];

const CARD = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)]';

/** Rota /jornal: passado à esquerda, notícias no centro e prioridades à direita. */
export function AreaJournalPage() {
  const { student } = useStudentSession();
  const areaMeta = AREA_CATALOG[student.area];
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = FILTERS.find((f) => f.param === (searchParams.get('secao') ?? '')) ?? FILTERS[0];

  const [items, setItems] = useState<LiveJournalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reading, setReading] = useState<LiveJournalItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems((await api.journal()).items);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, student.area]);

  // Edital do catálogo tem data de cadastro, não de publicação: não é novidade.
  const news = items.filter((item) => item.kind !== 'edital');
  // O centro fica com as novas: as 6 primeiras do mês e tudo dos últimos 3 dias.
  const [now] = useState(Date.now);
  const recent = news.filter((item, index) => {
    const days = (now - item.publishedAtMs) / DAY;
    return index < FEED_SIZE ? days < 30 : index < FEED_MAX && days < 3;
  });
  const feed = filter.section ? news.filter((item) => item.section === filter.section) : recent;
  const past = [
    ...news.filter((item) => !recent.includes(item)),
    ...items.filter((item) => item.kind === 'edital'),
  ];
  const priorities = items.filter((item) => item.priority);

  const choose = (param: string) => {
    setSearchParams(param ? { secao: param } : {});
    window.scrollTo({ top: 0 });
  };

  const today = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="animate-fade-slide space-y-6">
      <header className="border-y-2 border-[var(--ink-primary)]/15 py-5 text-center">
        <p className="text-xs text-[var(--ink-muted)]">
          <span className="inline-block first-letter:uppercase">{today}</span> • {areaMeta.name}
        </p>
        <h1 className="font-editorial mt-2 text-4xl tracking-tight text-[var(--ink-primary)] sm:text-5xl">
          {areaMeta.journalTitle}
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          Leis, decisões e concursos da sua área, direto das agências oficiais de notícias.
        </p>
      </header>

      {error ? (
        <div role="alert" className="rounded-3xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          <p>{error}</p>
          <button type="button" onClick={() => void load()} className="mt-3 min-h-11 font-semibold underline">
            Tentar de novo
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <p role="status" className={`${CARD} flex items-center justify-center gap-2 p-12 text-sm text-[var(--ink-muted)]`}>
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          Buscando as notícias...
        </p>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_16rem] md:grid-rows-[auto_1fr] xl:grid-cols-[16rem_minmax(0,1fr)_17rem]">
          {/* No celular, a prioridade vem primeiro e o passado fica no fim. */}
          <aside
            aria-labelledby="prioridade"
            className="rounded-3xl border-2 border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 md:col-start-2 md:row-start-1 xl:sticky xl:top-20 xl:col-start-3"
          >
            <h2 id="prioridade" className="flex items-center gap-2 font-semibold text-[var(--accent-ink)]">
              <Flame className="h-5 w-5" /> Prioridade agora
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">O mais importante dos últimos 15 dias.</p>
            {priorities.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--ink-secondary)]">Nada urgente por enquanto.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {priorities.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setReading(item)}
                      className="w-full rounded-2xl border border-transparent bg-[var(--surface-card)] p-3 text-left hover:border-[var(--accent)]"
                    >
                      <span className="flex items-center justify-between gap-2 text-xs">
                        <span className="rounded-md bg-[var(--accent)] px-2 py-0.5 font-semibold text-white">
                          {item.priority}
                        </span>
                        <span className="text-[var(--ink-muted)]">{shortDate(item.publishedAtMs)}</span>
                      </span>
                      <span className="mt-2 block text-sm font-semibold leading-snug text-[var(--ink-primary)]">
                        {item.title}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </aside>

          <section
            aria-label="Notícias"
            className="space-y-4 md:col-start-1 md:row-span-2 md:row-start-1 xl:col-start-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              {FILTERS.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={option === filter}
                  onClick={() => choose(option.param)}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold transition ${
                    option === filter
                      ? 'bg-[var(--accent)] text-white'
                      : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
              <button
                type="button"
                disabled={loading}
                onClick={() => void load()}
                aria-label="Atualizar as notícias"
                title="Atualizar as notícias"
                className="ml-auto grid h-11 w-11 place-items-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent)] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {feed.length === 0 && (
              <p className={`${CARD} p-8 text-center text-sm text-[var(--ink-secondary)]`}>
                Ainda não há notícias aqui. As agências oficiais são consultadas a cada 2 horas.
              </p>
            )}

            {feed.map((item, index) => (
              <article key={item.id} className={`${CARD} overflow-hidden`}>
                <NewsPicture
                  item={item}
                  area={student.area}
                  className={index === 0 ? 'aspect-[16/9]' : 'aspect-[21/9]'}
                />
                <div className="p-5">
                  <p className="text-xs text-[var(--ink-muted)]">
                    <strong className="text-[var(--accent-ink)]">{sectionLabel(item)}</strong> •{' '}
                    {shortDate(item.publishedAtMs)}
                  </p>
                  <h2
                    className={`font-editorial mt-2 leading-tight text-[var(--ink-primary)] ${
                      index === 0 ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                    }`}
                  >
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">{item.summary}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setReading(item)}
                      aria-label={`Ler mais: ${item.title}`}
                      className="min-h-11 text-sm font-semibold text-[var(--accent)] hover:underline"
                    >
                      Ler mais
                    </button>
                    <span className="text-xs text-[var(--ink-muted)]">
                      Fonte: {item.source ?? 'texto oficial, revisado pela equipe'}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </section>

          <aside
            aria-labelledby="passado"
            className="space-y-4 md:col-start-2 md:row-start-2 xl:col-start-1 xl:row-start-1"
          >
            <h2 id="passado" className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
              <History className="h-5 w-5 text-[var(--accent)]" /> O que já passou
            </h2>
            <PastList
              title="Governo na sua área"
              icon={Landmark}
              items={past.filter((item) => item.section === 'Legislação')}
              onRead={setReading}
              onAll={() => choose('Legislação')}
            />
            <PastList
              title="Concursos e bancas"
              icon={ScrollText}
              items={past.filter((item) => item.section === 'Editais & Bancas')}
              onRead={setReading}
              onAll={() => choose('Bancas')}
            />
          </aside>
        </div>
      )}

      {reading && (
        <NewsReader key={reading.id} item={reading} area={student.area} onClose={() => setReading(null)} />
      )}
    </div>
  );
}

interface PastListProps {
  title: string;
  icon: typeof Landmark;
  items: LiveJournalItem[];
  onRead: (item: LiveJournalItem) => void;
  onAll: () => void;
}

function PastList({ title, icon: Icon, items, onRead, onAll }: PastListProps) {
  return (
    <section className={`${CARD} p-4`}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
        <Icon className="h-4 w-4 text-[var(--accent)]" /> {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--ink-muted)]">Nada mais antigo por aqui ainda.</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
          {items.slice(0, PAST_SIZE).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onRead(item)} className="group w-full py-2.5 text-left">
                <span className="block text-xs text-[var(--ink-muted)]">
                  {item.kind === 'edital' ? 'Edital do catálogo' : shortDate(item.publishedAtMs)}
                </span>
                <span className="mt-0.5 line-clamp-3 text-sm leading-snug text-[var(--ink-secondary)] group-hover:text-[var(--accent)]">
                  {item.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={onAll}
        aria-label={`Ver todas: ${title}`}
        className="mt-1 min-h-11 text-sm font-semibold text-[var(--accent)] hover:underline"
      >
        Ver todas
      </button>
    </section>
  );
}
