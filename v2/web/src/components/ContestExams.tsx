import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Landmark, Loader2 } from 'lucide-react';
import { useStudentSession } from '../context/StudentSessionContext.tsx';
import { api, errorMessage } from '../services/api.ts';
import type { ContestExam } from '../types/mvp.ts';

/** Uma prova para cada concurso publicado, com as disciplinas e os pesos do edital. */
export function ContestExams() {
  const { student } = useStudentSession();
  const [contests, setContests] = useState<ContestExam[] | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    api.exams().then(
      (data) => active && setContests(data.contests),
      (error) => active && setErrorMsg(errorMessage(error))
    );
    return () => {
      active = false;
    };
  }, [student.area]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <Landmark className="h-5 w-5 text-[var(--accent)]" />
        <div>
          <h2 className="text-lg font-bold text-[var(--ink-primary)]">4. Provas por Concurso</h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Treinos com as disciplinas e os pesos de cada concurso. Sem penalidade.
          </p>
        </div>
      </div>

      {errorMsg ? (
        <p className="text-sm text-red-700">{errorMsg}</p>
      ) : !contests ? (
        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {contests.map((contest) => {
            const previousResult = student.examResults[contest.id];
            return (
              <article
                key={contest.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 transition hover:border-[var(--accent-border)]"
              >
                <div>
                  <p className="text-xs font-medium text-[var(--ink-muted)]">
                    {contest.status === 'aberto' ? 'Aberto' : 'Previsto'} • {contest.board}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-[var(--ink-primary)]">
                    {contest.organ}
                  </h3>
                  <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">{contest.role}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {previousResult ? (
                    <Link
                      to={`/prova/${contest.id}/resultado`}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Última nota: {previousResult.scorePercent}% →
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">
                      {contest.questionCount} questões • {contest.durationMinutes} min
                    </span>
                  )}
                  <Link
                    to={`/prova/${contest.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    {previousResult ? 'Refazer prova' : 'Fazer prova'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
