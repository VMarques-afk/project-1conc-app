import { Link } from 'react-router-dom';
import type { Book } from '../../types/school.ts';
import { Person } from './book/drawings.tsx';
import { placementLink } from './lessonLink.ts';

/** O que o professor sabe do aluno nesta matéria, com o convite para o nivelamento. */
export function ProfessorCard(props: { subjectId: string; professor: Book['professor'] }) {
  const { subjectId, professor } = props;
  return (
    <section
      aria-label="Seu professor"
      className="flex flex-col gap-4 rounded-3xl border-2 border-[var(--accent-border)] bg-[var(--accent-soft)] p-5 sm:flex-row sm:items-center"
    >
      <Person role="professora" className="h-20 w-20 shrink-0" />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-bold text-[var(--ink-primary)]">
          {professor.measured ? `Seu nível: ${professor.name}` : 'Vamos descobrir o seu nível?'}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
          {professor.reason}
          {professor.placement &&
            !professor.measured &&
            ' Com 10 perguntas, começo do ponto certo para você.'}
        </p>
      </div>
      {professor.placement && (
        <Link
          to={placementLink(subjectId)}
          className={`shrink-0 rounded-xl px-5 py-3 text-center text-sm font-semibold ${
            professor.measured
              ? 'border border-[var(--accent)] text-[var(--accent-ink)]'
              : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
          }`}
        >
          {professor.measured ? 'Medir de novo' : 'Fazer o nivelamento'}
        </Link>
      )}
    </section>
  );
}
