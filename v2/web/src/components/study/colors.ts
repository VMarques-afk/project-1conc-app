export interface SubjectColor {
  fill: string;
  /** Texto legível sobre `fill`. */
  ink: string;
}

const WHITE = '#ffffff';
const DARK = '#191919';

// Ordem validada para daltonismo entre cores vizinhas. Não reordenar nem repetir.
const PALETTE: SubjectColor[] = [
  { fill: '#257de0', ink: WHITE },
  { fill: '#f47230', ink: DARK },
  { fill: '#00b894', ink: DARK },
  { fill: '#f2a600', ink: DARK },
  { fill: '#ee7fac', ink: DARK },
  { fill: '#008a17', ink: WHITE },
  { fill: '#6a4ce2', ink: WHITE },
  { fill: '#ec4647', ink: DARK },
];
const OTHER: SubjectColor = { fill: '#64748b', ink: WHITE };

/** Cada disciplina tem a mesma cor em toda a página; da nona em diante, cinza. */
export function subjectColors(subjects: Array<{ id: string }>): Record<string, SubjectColor> {
  return Object.fromEntries(subjects.map((s, i) => [s.id, PALETTE[i] ?? OTHER]));
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)}h${String(rest).padStart(2, '0')}` : `${minutes / 60}h`;
}

/** Horas de estudo, a partir de um número com casas decimais. */
export const formatHours = (hours: number) => formatDuration(Math.round(hours * 60) * 60);

/** "2026-12-26" sem deslocar o dia pelo fuso. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return parseDay(day).toLocaleDateString('pt-BR', options);
}
