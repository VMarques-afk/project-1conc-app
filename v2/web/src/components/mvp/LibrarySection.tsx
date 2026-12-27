import { useMemo } from 'react';
import { api } from '../../services/api.ts';
import { useApi } from '../../hooks.ts';
import type { LibraryItem } from '../../types/mvp.ts';
import { ApiErrorNotice } from './ApiErrorNotice.tsx';

/** Leis e conteúdos vigentes do acervo, os mesmos que baseiam aulas e questões. */
export function LibrarySection({ query }: { query: string }) {
  const { data, error, reload } = useApi(api.library);

  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const bySubject = new Map<string, LibraryItem[]>();
    for (const item of data?.items ?? []) {
      const haystack = `${item.subject} ${item.topic} ${item.sourceReference} ${item.content}`;
      if (term && !haystack.toLowerCase().includes(term)) continue;
      bySubject.set(item.subject, [...(bySubject.get(item.subject) ?? []), item]);
    }
    return Array.from(bySubject);
  }, [data, query]);

  if (error) return <ApiErrorNotice message={error} onRetry={() => void reload()} />;
  if (groups.length === 0) return null;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[var(--ink-primary)]">Legislação e acervo vigente</h2>
        <p className="text-xs text-[var(--ink-secondary)]">
          Conteúdo com fonte identificada. É a mesma base das aulas e das questões.
        </p>
      </div>
      {groups.map(([subject, items]) => (
        <div
          key={subject}
          className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5"
        >
          <h3 className="text-sm font-semibold text-[var(--ink-primary)]">{subject}</h3>
          <div className="mt-3 divide-y divide-[var(--border-subtle)]">
            {items.map((item) => (
              <details key={item.id} className="py-2.5">
                <summary className="cursor-pointer text-xs font-medium text-[var(--ink-primary)]">
                  {item.sourceReference}
                </summary>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {item.content}
                </p>
              </details>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
