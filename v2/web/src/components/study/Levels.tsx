import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Lesson, Level } from '../../types/school.ts';
import { lessonLink } from './lessonLink.ts';

export const LEVELS: Record<Level, { name: string; text: string }> = {
  1: { name: 'Fundamentos', text: 'Do zero: conceitos e regra geral.' },
  2: { name: 'Aprofundamento', text: 'Exceções, diferenças e o porquê.' },
  3: { name: 'Nível de prova', text: 'Casos difíceis e pegadinhas.' },
};
const ALL: Level[] = [1, 2, 3];

/** Resumo de um capítulo em uma linha: níveis vencidos e o atual. */
export function LevelDots({ level, passed }: { level: Level; passed: Level[] }) {
  return (
    <span className="mt-1.5 flex items-center gap-1.5">
      {ALL.map((n) => (
        <span
          key={n}
          aria-hidden
          className={`h-1.5 w-6 rounded-full ${
            passed.includes(n)
              ? 'bg-emerald-600'
              : n === level
                ? 'bg-[var(--accent)]'
                : 'bg-[var(--border-strong)]'
          }`}
        />
      ))}
      <span className="text-xs text-[var(--ink-secondary)]">{LEVELS[level].name}</span>
      {passed.length > 0 && <span className="sr-only">, {passed.length} de 3 níveis vencidos</span>}
    </span>
  );
}

/** Os três níveis na capa. O aluno pode seguir o professor ou escolher outro. */
export function LevelSteps({ lesson }: { lesson: Lesson }) {
  return (
    <nav aria-label="Níveis deste capítulo">
      <ol className="grid gap-3 sm:grid-cols-3">
        {ALL.map((n) => {
          const current = n === lesson.level;
          const done = lesson.professor.passed.includes(n);
          return (
            <li key={n}>
              <Link
                to={lessonLink(lesson, n)}
                aria-current={current ? 'step' : undefined}
                className={`block h-full rounded-2xl border-2 px-4 py-3 ${
                  current
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--accent-border)]'
                }`}
              >
                <span className="flex items-center justify-between gap-2 text-sm font-bold text-[var(--ink-primary)]">
                  {n}. {LEVELS[n].name}
                  {done && <Check aria-label="Vencido" className="h-4 w-4 shrink-0 text-emerald-700" />}
                </span>
                <span className="mt-1 block text-xs text-[var(--ink-secondary)]">{LEVELS[n].text}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
