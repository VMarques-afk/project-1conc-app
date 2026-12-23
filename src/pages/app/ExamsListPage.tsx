import { Link } from 'react-router-dom';
import { ArrowRight, Clock, FileCheck2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getExamsForArea } from '../../mocks/exams.ts';

/**
 * Rota /provas — Central de Provas & Simulados Blindados
 */
export function ExamsListPage() {
  const { student } = useStudentSession();
  const areaMeta = AREA_CATALOG[student.area];
  const exams = getExamsForArea(student.area);

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Central de Provas • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Simulados em Ambiente Blindado
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Ao entrar em uma prova, a navegação e o chat são removidos até a entrega final.
          </p>
        </div>
      </div>

      {/* Aviso transparente da regra blindada */}
      <div className="flex items-start gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/60 p-4 text-xs text-[var(--ink-secondary)]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
        <p>
          <strong className="text-[var(--ink-primary)]">Compromisso de Prova Real:</strong> Não há
          correção questão a questão. Abandonar antes de clicar em &ldquo;Finalizar Prova&rdquo;
          registra penalidade automática de constância no seu histórico.
        </p>
      </div>

      {/* Lista de provas da área */}
      <div className="grid gap-5 md:grid-cols-2">
        {exams.map((exam) => {
          const previousResult = student.examResults[exam.id];

          return (
            <article
              key={exam.id}
              className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 transition hover:border-[var(--accent-border)] hover:shadow-md hover:shadow-black/4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-ink)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {exam.isDiagnostic ? 'Mini-Teste Diagnóstico' : 'Simulado Blindado'}
                  </span>
                  <span className="text-xs font-medium text-[var(--ink-muted)]">
                    Banca {exam.board}
                  </span>
                </div>

                <h2 className="mt-4 text-lg font-semibold text-[var(--ink-primary)]">
                  {exam.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {exam.subtitle}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[var(--ink-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <FileCheck2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                    {exam.questions.length} questões
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Tempo sugerido: {exam.durationMinutes} min
                  </span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                {previousResult ? (
                  <Link
                    to={`/prova/${exam.id}/resultado`}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    Último resultado: {previousResult.scorePercent}% →
                  </Link>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">Ainda não realizado</span>
                )}

                <Link
                  to={exam.isDiagnostic ? '/diagnostico' : `/prova/${exam.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                >
                  {previousResult ? 'Refazer Prova' : 'Entrar no Modo Prova'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
