import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, BookOpen, Calculator, Car, CheckCircle2, Circle, Earth, Landmark, Loader2, Monitor,
  PenLine, PlayCircle, RotateCcw, TrendingUp, Scale, Search, Atom, Banknote, Brain, SpellCheck,
  type LucideIcon,
} from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { LibrarySection } from '../../components/mvp/LibrarySection.tsx';
import { Owl } from '../../components/study/book/drawings.tsx';
import { LevelDots } from '../../components/study/Levels.tsx';
import { ProfessorCard } from '../../components/study/ProfessorCard.tsx';
import { bookLink, lessonLink } from '../../components/study/lessonLink.ts';
import { useApi } from '../../hooks.ts';
import { api } from '../../services/api.ts';
import type { Book, TopicStatus } from '../../types/school.ts';

const STATUS: Record<TopicStatus, { label: string; icon: typeof Circle }> = {
  nova: { label: 'Abrir', icon: Circle },
  em_andamento: { label: 'Continuar', icon: PlayCircle },
  avancar: { label: 'Subir de nível', icon: TrendingUp },
  revisar: { label: 'Revisar', icon: RotateCcw },
  concluida: { label: 'Concluído', icon: CheckCircle2 },
  dispensada: { label: 'Você já sabia', icon: CheckCircle2 },
};
// Capas: todas com contraste suficiente para o texto branco.
const COVERS = ['#1e4d7b', '#9a3412', '#166534', '#7e22ce', '#9d174d', '#155e75', '#854d0e', '#3730a3'];

// Desenho da capa: vale o primeiro termo que aparecer no nome, já sem acentos.
const DRAWINGS: Array<[RegExp, LucideIcon]> = [
  [/redacao/, PenLine],
  [/portugu/, SpellCheck],
  [/logic/, Brain],
  [/matematica|contab/, Calculator],
  [/transito/, Car],
  [/fisica|quimica|petroleo/, Atom],
  [/historia|geografia|gerais/, Earth],
  [/banc|economia|orcament|financ|tribut/, Banknote],
  [/constitucional|administrativ|legislativ|controle/, Landmark],
  [/dados|informa|rede|software|sistemas|cloud|python|ti\b/, Monitor],
  [/direito|penal|etica|estatuto|criminolog/, Scale],
];

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const isDone = (status: TopicStatus) => !['nova', 'em_andamento', 'avancar'].includes(status);

/** Rota /materiais: a estante. Com ?livro=…, o sumário de um livro. */
export function MaterialsPage() {
  const { data, error, reload } = useApi(api.books);
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');

  if (error) return <ApiErrorNotice message={error} onRetry={() => void reload()} />;
  if (!data)
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Arrumando sua estante…
      </p>
    );

  const { books } = data;
  const cover = (book: Book) => COVERS[books.indexOf(book) % COVERS.length];
  const open = books.find((b) => b.id === params.get('livro'));
  if (open) return <Chapters book={open} cover={cover(open)} />;

  const term = plain(query.trim());
  const found = books.flatMap((book) =>
    book.topics
      .filter((t) => plain(`${book.name} ${t.topic}`).includes(term))
      .map((t) => ({ book, ...t }))
  );

  return (
    <div className="animate-fade-slide space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-4">
          <Owl mood="ensina" className="h-20 w-20 shrink-0" />
          <div>
            <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">Minha estante</h1>
            <p className="mt-1 max-w-xl text-sm text-[var(--ink-secondary)]">
              Escolha um livro e um capítulo. Cada página ensina uma ideia, com desenho e exemplo, e
              termina com uma pergunta.
            </p>
          </div>
        </div>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Buscar assunto</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar assunto"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] py-2.5 pr-3 pl-10 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-ring)] focus:outline-none"
          />
        </label>
      </header>

      {term ? (
        <section>
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">
            {found.length === 0 ? 'Nenhum capítulo com esse nome' : 'Capítulos encontrados'}
          </h2>
          {found.length > 0 && <TopicList items={found} />}
        </section>
      ) : (
        <>
          <Shelf
            title="Livros do seu concurso"
            books={books.filter((b) => b.group === 'edital')}
            cover={cover}
          />
          <Shelf
            title="Reforço da base escolar"
            books={books.filter((b) => b.group === 'base')}
            cover={cover}
          />
        </>
      )}

      <LibrarySection query={query} />
    </div>
  );
}

function Shelf(props: { title: string; books: Book[]; cover: (book: Book) => string }) {
  return (
    <section>
      <h2 className="text-base font-semibold text-[var(--ink-primary)]">{props.title}</h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
        {props.books.map((book) => {
          const done = book.topics.filter((t) => isDone(t.status)).length;
          const Drawing = DRAWINGS.find(([term]) => term.test(plain(book.name)))?.[1] ?? BookOpen;
          return (
            <li key={book.id}>
              <Link
                to={bookLink(book.id)}
                className="flex aspect-[3/4] flex-col justify-between rounded-l-md rounded-r-2xl border-l-8 border-black/25 p-4 text-white shadow-md transition hover:-translate-y-1 hover:shadow-xl"
                style={{ backgroundColor: props.cover(book) }}
              >
                <span className="font-editorial text-lg leading-tight break-words hyphens-auto sm:text-xl">
                  {book.name}
                </span>
                <Drawing aria-hidden strokeWidth={1.25} className="mx-auto h-1/3 w-1/2 opacity-90" />
                <span className="border-t border-white/40 pt-2 text-xs">
                  {done} de {book.topics.length} capítulos
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Chapters({ book, cover }: { book: Book; cover: string }) {
  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-5">
      <Link
        to="/materiais"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]"
      >
        <ArrowLeft className="h-4 w-4" /> Minha estante
      </Link>
      <header
        className="rounded-l-md rounded-r-3xl border-l-8 border-black/25 px-6 py-8 text-white"
        style={{ backgroundColor: cover }}
      >
        <h1 className="font-editorial text-3xl">{book.name}</h1>
        <p className="mt-2 text-sm">
          Se o capítulo ainda não foi escrito, ele é preparado na hora, em alguns minutos.
        </p>
      </header>
      <ProfessorCard subjectId={book.id} professor={book.professor} />
      <section>
        <h2 className="text-base font-semibold text-[var(--ink-primary)]">Capítulos</h2>
        <TopicList items={book.topics.map((t) => ({ book, ...t }))} />
      </section>
    </div>
  );
}

function TopicList({ items }: { items: Array<{ book: Book } & Book['topics'][number]> }) {
  return (
    <ol className="mt-3 divide-y divide-[var(--border-subtle)] rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
      {items.map(({ book, topic, status, level, passed }) => {
        const { label, icon: Icon } = STATUS[status];
        return (
          <li key={`${book.id}|${topic}`}>
            <Link
              to={lessonLink({ subjectId: book.id, topic })}
              className="flex items-center gap-4 px-5 py-4 hover:bg-[var(--accent-soft)]/60"
            >
              <Icon aria-hidden className="h-5 w-5 shrink-0 text-[var(--accent)]" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[var(--ink-primary)]">{topic}</span>
                <span className="block text-xs text-[var(--ink-secondary)]">{book.name}</span>
                <LevelDots level={level} passed={passed} />
              </span>
              <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{label}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
