import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Loader2, SlidersHorizontal } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { PlanCalendar } from '../../components/study/PlanCalendar.tsx';
import { StudyGoalForm } from '../../components/study/StudyGoalForm.tsx';
import { formatDay, formatHours, subjectColors, type SubjectColor } from '../../components/study/colors.ts';
import { lessonLink } from '../../components/study/lessonLink.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { api } from '../../services/api.ts';
import type { StudyPlan } from '../../types/mvp.ts';

const CARD = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5';
const TITLE = 'text-lg font-bold text-[var(--ink-primary)]';

const VERDICT: Record<StudyPlan['load']['id'], { title: string; text: string }> = {
  folgado: {
    title: 'Seu tempo cobre o plano máximo',
    text: 'O que sobrar vira revisão, questões e simulados.',
  },
  equilibrado: {
    title: 'Seu tempo passa do plano mínimo',
    text: 'O que passa do mínimo vai para o que vale mais pontos e para o que você menos domina.',
  },
  apertado: {
    title: 'O tempo é curto: estudo intenso',
    text: 'Nem o plano mínimo cabe. O plano fica só com as matérias que rendem mais pontos.',
  },
};

/** Primeiro acesso: o aluno conhece o plano antes do teste inicial e do resto do site. */
export function FirstPlanPage() {
  return (
    <main className="min-h-screen bg-[var(--surface-bg)] px-4 py-8 sm:px-6">
      <StudyPlanPage first />
      <div className="mx-auto mt-6 max-w-4xl">
        <Link
          to="/diagnostico"
          className="flex items-center justify-between gap-4 rounded-3xl bg-[var(--accent)] px-6 py-5 text-white transition hover:bg-[var(--accent-hover)]"
        >
          <span>
            <span className="block text-base font-bold">Fazer o teste inicial</span>
            <span className="block text-sm">
              4 questões rápidas para ajustar este plano ao seu nível.
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0" />
        </Link>
      </div>
    </main>
  );
}

/** Rota /estudos/plano: o que estudar, quanto tempo e quantos pontos vale, até a prova. */
export function StudyPlanPage({ first = false }: { first?: boolean }) {
  // `null` é o concurso do aluno.
  const [contestId, setContestId] = useState<string | null>(null);
  const load = useCallback(() => api.studyPlan(contestId), [contestId]);
  const { data, error, reload } = useApi(load);

  if (error) return <ApiErrorNotice message={error} onRetry={() => void reload()} />;
  if (!data)
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Montando seu plano…
      </p>
    );
  return (
    <PlanView
      plan={data}
      first={first}
      onContest={setContestId}
      onSaved={() => (contestId === null ? void reload() : setContestId(null))}
    />
  );
}

function PlanView(props: {
  plan: StudyPlan;
  first: boolean;
  onContest: (id: string | null) => void;
  onSaved: () => void;
}) {
  const { plan, first, onContest, onSaved } = props;
  const { updateProfile } = useStudentSession();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const colors = useMemo(() => subjectColors(plan.subjects), [plan.subjects]);
  const needsGoal = plan.mine && !plan.contest && !plan.examDate;

  const follow = async () => {
    if (!plan.contest) return;
    setSaving(true);
    const saved = await updateProfile({ targetContest: plan.contest.id });
    setSaving(false);
    if (saved) onSaved();
  };

  return (
    <div className="animate-fade-slide mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--accent)]">
            {plan.contest ? `${plan.contest.organ} • ${plan.contest.role}` : 'Plano pela sua área'}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Plano de estudos
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {plan.days > 0
              ? `De hoje até ${formatDay(plan.planUntil, { day: 'numeric', month: 'long', year: 'numeric' })}: ${plan.days} ${plan.days === 1 ? 'dia' : 'dias'}.`
              : 'A prova é hoje. Boa prova!'}
            {plan.assumedDate && ' Sem data marcada, o plano considera 12 meses.'}
          </p>
        </div>
        {plan.mine && !needsGoal && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Mudar data e tempo
          </button>
        )}
      </header>

      {plan.mine && (needsGoal || editing) && (
        <StudyGoalForm
          study={plan}
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
          onCancel={needsGoal ? undefined : () => setEditing(false)}
        />
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-xs font-semibold text-[var(--ink-secondary)]">
          Ver o plano de outro concurso
          <select
            value={plan.mine ? '' : (plan.contest?.id ?? '')}
            onChange={(e) => onContest(e.target.value || null)}
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2.5 text-sm text-[var(--ink-primary)]"
          >
            <option value="">Meu plano</option>
            {plan.contests.map((c) => (
              <option key={c.id} value={c.id}>
                {c.organ} — {c.role} ({c.board})
              </option>
            ))}
          </select>
        </label>
        {!plan.mine && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void follow()}
            className="rounded-xl bg-[var(--accent)] px-5 py-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Seguir este concurso'}
          </button>
        )}
      </div>

      {plan.days > 0 && <LoadCard plan={plan} />}
      <Subjects plan={plan} colors={colors} links={plan.mine && !first} />
      {plan.months.length > 0 && <PlanCalendar plan={plan} colors={colors} />}

      <p className="text-xs text-[var(--ink-muted)]">
        Os pontos vêm do edital cadastrado no 1Conc: confira os pesos e a data no edital oficial. As
        horas são estimativas e mudam conforme você estuda e faz provas.
      </p>
    </div>
  );
}

/** Minutos por dia de um dos planos; acima de 10 horas, não é um plano possível. */
function perDay(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes === 0) return 'já cumprido';
  return minutes > 600 ? 'não cabe no prazo' : `${formatHours(minutes / 60)} por dia`;
}

function LoadCard({ plan }: { plan: StudyPlan }) {
  const { load } = plan;
  const verdict = VERDICT[load.id];
  const columns = [
    {
      label: 'Falta para o plano mínimo',
      hours: load.min.hours,
      day: perDay(load.min.minutesPerDay),
      text: 'Fundamentos de cada assunto, questões básicas e revisão.',
    },
    {
      label: 'Seu tempo',
      hours: load.availableHours,
      day: perDay(plan.dailyMinutes),
      text: 'O que você tem até a prova, estudando todos os dias.',
    },
    {
      label: 'Falta para o plano máximo',
      hours: load.max.hours,
      day: perDay(load.max.minutesPerDay),
      text: 'Fundamentos, aprofundamento e nível de prova em todos os assuntos.',
    },
  ];

  return (
    <section className={CARD}>
      <h2 className={TITLE}>{verdict.title}</h2>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">{verdict.text}</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {columns.map((c, i) => (
          <div
            key={c.label}
            className={`rounded-2xl border p-4 ${
              i === 1
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)]'
            }`}
          >
            <dt className="text-xs font-semibold text-[var(--ink-secondary)]">{c.label}</dt>
            <dd className="mt-1 text-2xl font-black text-[var(--ink-primary)]">
              {formatHours(Math.round(c.hours))}
            </dd>
            <dd className="text-sm font-semibold text-[var(--ink-primary)]">{c.day}</dd>
            <dd className="mt-1 text-xs text-[var(--ink-secondary)]">{c.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Subjects(props: {
  plan: StudyPlan;
  colors: Record<string, SubjectColor>;
  links: boolean;
}) {
  const { plan, colors, links } = props;
  return (
    <section>
      <h2 className={TITLE}>O que você vai estudar</h2>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Toque em uma matéria para ver os assuntos.
      </p>
      <div className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
        {plan.subjects.map((s) => (
          <details key={s.id}>
            <summary className="flex cursor-pointer items-center gap-3 px-5 py-4 hover:bg-[var(--accent-soft)]/60">
              <span
                aria-hidden
                className="h-9 w-1.5 shrink-0 rounded-full"
                style={{ background: colors[s.id].fill }}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[var(--ink-primary)]">
                  {s.name}
                </span>
                <span className="block text-xs text-[var(--ink-secondary)]">
                  {s.plannedMinutes > 0
                    ? `${formatHours(s.plannedMinutes / 60)} no seu plano`
                    : 'Fora do plano por falta de tempo'}{' '}
                  • mínimo {formatHours(s.minHours)} • máximo {formatHours(s.maxHours)}
                  {s.doneHours > 0 && ` • ${formatHours(s.doneHours)} já estudadas`}
                </span>
                {s.plannedMinutes > 0 && s.plannedMinutes / 60 + s.doneHours < s.minHours && (
                  <span className="block text-xs font-semibold text-amber-900">
                    Abaixo do mínimo: estude um pouco mais por dia para completar.
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-lg leading-none font-black text-[var(--ink-primary)]">
                  {s.points.toLocaleString('pt-BR')}
                </span>
                <span className="text-xs text-[var(--ink-secondary)]">de 100 pontos</span>
              </span>
            </summary>
            <ul className="space-y-3 px-5 pb-5 pl-10">
              {plan.topics
                .filter((t) => t.subjectId === s.id)
                .map((t) => (
                  <li key={t.topic} className="text-sm">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {links ? (
                        <Link to={lessonLink(t)} className="hover:underline">
                          {t.topic}
                        </Link>
                      ) : (
                        t.topic
                      )}
                    </span>
                    <span className="block text-xs text-[var(--ink-secondary)]">
                      {t.plannedMinutes > 0
                        ? `${formatHours(t.plannedMinutes / 60)} no seu plano`
                        : 'Fora do plano por falta de tempo'}{' '}
                      • mínimo {formatHours(t.minHours)} • máximo {formatHours(t.maxHours)}
                    </span>
                    <span className="block text-xs text-[var(--ink-secondary)]">
                      {t.material.chapters > 0
                        ? `${t.material.chapters} de 3 níveis do capítulo prontos`
                        : 'Capítulo escrito quando você abrir o assunto'}{' '}
                      • {t.material.questions}{' '}
                      {t.material.questions === 1 ? 'questão' : 'questões'} • {t.material.cards}{' '}
                      {t.material.cards === 1 ? 'card' : 'cards'}
                    </span>
                  </li>
                ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  );
}
