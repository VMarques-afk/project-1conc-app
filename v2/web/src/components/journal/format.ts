import type { LiveJournalItem } from '../../types/mvp.ts';

const DAY = 86_400_000;

const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** "Hoje, 13:45", "Ontem", "Há 3 dias" ou a data. */
export function shortDate(ms: number): string {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(ms)) / DAY);
  if (days <= 0)
    return `Hoje, ${new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'Ontem';
  if (days < 7) return `Há ${days} dias`;
  return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const fullDate = (ms: number) =>
  new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

export const sectionLabel = (item: LiveJournalItem) =>
  item.section === 'Legislação' ? 'Governo e leis' : 'Concursos e bancas';
