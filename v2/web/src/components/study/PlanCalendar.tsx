import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { PlanDay, PlanMonth, StudyPlan } from '../../types/mvp.ts';
import { formatDay, formatHours, parseDay, type SubjectColor } from './colors.ts';

interface Props {
  plan: StudyPlan;
  colors: Record<string, SubjectColor>;
}

const minutesOf = (days: PlanDay[]) =>
  days.reduce((sum, d) => sum + d.blocks.reduce((a, b) => a + b.minutes, 0), 0);

/** Dias seguidos agrupados pela semana, de segunda a domingo. */
function weeksOf(days: PlanDay[]): PlanDay[][] {
  const weeks: PlanDay[][] = [];
  for (const day of days) {
    if (weeks.length === 0 || parseDay(day.date).getDay() === 1) weeks.push([]);
    weeks[weeks.length - 1].push(day);
  }
  return weeks;
}

/** O plano por ano, mês, semana e dia. */
export function PlanCalendar({ plan, colors }: Props) {
  const years = [...new Set(plan.months.map((m) => m.month.slice(0, 4)))];

  return (
    <section>
      <h2 className="text-lg font-bold text-[var(--ink-primary)]">Quando estudar</h2>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        O peso vai de 1 a 4 e sobe conforme a prova chega: menos teoria, mais questões, revisão e
        simulados.
      </p>
      {years.map((year) => {
        const months = plan.months.filter((m) => m.month.startsWith(year));
        return (
          <div key={year} className="mt-4">
            <h3 className="text-sm font-bold text-[var(--ink-primary)]">
              {year}{' '}
              <span className="font-normal text-[var(--ink-secondary)]">
                • {formatHours(minutesOf(months.flatMap((m) => m.days)) / 60)}
              </span>
            </h3>
            <div className="mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
              {months.map((m) => (
                <Month key={m.month} month={m} plan={plan} colors={colors} />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Month({ month, plan, colors }: Props & { month: PlanMonth }) {
  // Os dias só entram na página quando o mês é aberto: um plano longo tem centenas deles.
  const [open, setOpen] = useState(false);
  const totals = new Map<string, number>();
  for (const day of month.days)
    for (const b of day.blocks) {
      const id = plan.topics[b.topic].subjectId;
      totals.set(id, (totals.get(id) ?? 0) + b.minutes);
    }

  return (
    <details onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer list-none px-5 py-4 hover:bg-[var(--accent-soft)]/60">
        <span className="flex items-start justify-between gap-3">
          <span>
            <span className="block text-sm font-semibold text-[var(--ink-primary)] first-letter:uppercase">
              {formatDay(month.month, { month: 'long' })}
            </span>
            <span className="block text-xs text-[var(--ink-secondary)]">
              {month.phases.join(' e ')} • {formatHours(minutesOf(month.days) / 60)}
              {month.exams > 0 &&
                ` • ${month.exams} ${month.exams === 1 ? 'simulado' : 'simulados'}`}
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)]">
            Peso {month.intensity} de 4
            <ChevronDown
              aria-hidden
              className={`ml-1 inline h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </span>
        <span aria-hidden className="mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
          {plan.subjects
            .filter((s) => totals.has(s.id))
            .map((s) => (
              <span
                key={s.id}
                style={{ background: colors[s.id].fill, flexGrow: totals.get(s.id) }}
              />
            ))}
        </span>
      </summary>
      {open && (
        <div className="space-y-4 px-5 pb-5">
          <p className="text-xs text-[var(--ink-secondary)]">
            De cada 100 minutos: {month.mix.theory} de teoria, {month.mix.questions} de questões e{' '}
            {month.mix.review} de revisão.
          </p>
          {weeksOf(month.days).map((days) => (
            <Week key={days[0].date} days={days} plan={plan} colors={colors} />
          ))}
        </div>
      )}
    </details>
  );
}

function Week({ days, plan, colors }: Props & { days: PlanDay[] }) {
  const last = days[days.length - 1].date;
  const short = { day: 'numeric', month: 'short' } as const;

  return (
    <section>
      <h4 className="text-xs font-bold text-[var(--ink-primary)]">
        {days.length === 1
          ? formatDay(last, short)
          : `${formatDay(days[0].date, short)} a ${formatDay(last, short)}`}{' '}
        <span className="font-normal text-[var(--ink-secondary)]">
          • {formatHours(minutesOf(days) / 60)}
        </span>
      </h4>
      <ul className="mt-2 space-y-2">
        {days.map((day) => (
          <li key={day.date} className="flex gap-3 rounded-2xl bg-[var(--surface-subtle)] p-3">
            <span className="w-12 shrink-0 text-xs font-semibold text-[var(--ink-primary)]">
              {day.date === plan.today ? 'Hoje' : formatDay(day.date, { weekday: 'short' })}
              <span className="block font-normal text-[var(--ink-secondary)]">
                {formatDay(day.date, { day: '2-digit', month: '2-digit' })}
              </span>
            </span>
            <ul className="min-w-0 flex-1 space-y-1.5">
              {day.blocks.map((b) => {
                const topic = plan.topics[b.topic];
                return (
                  <li key={b.topic} className="flex items-start gap-2 text-xs">
                    <span
                      aria-hidden
                      className="mt-1 h-2 w-2 shrink-0 rounded-full"
                      style={{ background: colors[topic.subjectId].fill }}
                    />
                    <span className="min-w-0 flex-1 text-[var(--ink-secondary)]">
                      <strong className="text-[var(--ink-primary)]">
                        {plan.subjects.find((s) => s.id === topic.subjectId)?.name}
                      </strong>
                      : {topic.topic}
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--ink-primary)]">
                      {b.minutes} min
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
