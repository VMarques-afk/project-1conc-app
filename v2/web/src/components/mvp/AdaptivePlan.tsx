import type { StudentProgress } from '../../types/mvp.ts';

const LEVEL_LABEL = {
  iniciante: 'Iniciante',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
  especialista: 'Especialista',
} as const;

/** Mostra o que o motor adaptativo calculou: domínio, memória e próxima prioridade. */
export function AdaptivePlan({ progress }: { progress: StudentProgress }) {
  const next = progress.nextBatch[0];

  return (
    <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6">
      <h2 className="text-base font-semibold text-[var(--ink-primary)]">Seu plano adaptativo</h2>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Em ordem de prioridade. Considera o peso no edital, seus acertos, o tempo de resposta e o
        esquecimento.
      </p>
      {next && (
        <p className="mt-4 rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent-ink)]">
          Próximo foco: <strong>{next.subjectName}</strong>, em {next.topic}.
        </p>
      )}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead className="text-[var(--ink-muted)]">
            <tr>
              <th className="pb-2 font-medium">Disciplina</th>
              <th className="pb-2 font-medium">Domínio estimado</th>
              <th className="pb-2 font-medium">Memória</th>
              <th className="pb-2 font-medium">Nível da próxima questão</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--ink-primary)]">
            {progress.subjects.map((subject) => {
              const mastery = Math.round(subject.normalizedMastery * 100);
              const measured = subject.answeredCount > 0;
              return (
                <tr key={subject.subjectId}>
                  <td className="py-2.5 pr-3 font-semibold">{subject.subjectName}</td>
                  <td className="py-2.5 pr-3">
                    {measured ? (
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                          <span
                            className="block h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${mastery}%` }}
                          />
                        </span>
                        {mastery}%{!subject.isConfident && ' (poucas respostas)'}
                      </div>
                    ) : (
                      <span className="text-[var(--ink-muted)]">Ainda não medido</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    {!measured
                      ? '—'
                      : subject.needsSpacedReview
                        ? 'Revisar agora'
                        : `${Math.round(subject.retentionR * 100)}% retido`}
                  </td>
                  <td className="py-2.5">{LEVEL_LABEL[subject.recommendedLevel]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
