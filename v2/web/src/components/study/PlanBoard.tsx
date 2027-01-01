import { Link } from 'react-router-dom';
import { BookOpen, FileCheck2, Flag, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import type { StudyBlock, StudyOverview } from '../../types/mvp.ts';
import { lessonLink } from './lessonLink.ts';
import { formatDay, type SubjectColor } from './colors.ts';

interface Props {
  study: StudyOverview;
  colors: Record<string, SubjectColor>;
  selectedDay: string;
  onSelectDay: (day: string) => void;
  secondsToday: Record<string, number>;
  runningId: string | null;
  onToggleTimer: (subjectId: string) => void;
  onOpenCards: (subjectId: string) => void;
}

/** Semana de estudos e os blocos do dia escolhido. */
export function PlanBoard(props: Props) {
  const { study, colors, selectedDay, onSelectDay } = props;
  const day = study.week.find((d) => d.date === selectedDay) ?? study.week[0];
  const isToday = day.date === study.today;

  return (
    <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
      <h2 className="text-base font-semibold text-[var(--ink-primary)]">
        {isToday
          ? 'Missão de hoje'
          : `Plano de ${formatDay(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}`}
      </h2>

      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {study.week.map((d) => {
          const selected = d.date === day.date;
          const mark =
            d.date === study.examDate
              ? 'Prova oficial'
              : d.date === study.nextExam.date
                ? 'Próximo teste'
                : null;
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={selected}
              aria-label={`${formatDay(d.date, { weekday: 'long', day: 'numeric' })}${mark ? `, ${mark}` : ''}`}
              title={mark ?? undefined}
              onClick={() => onSelectDay(d.date)}
              className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-2 transition ${
                selected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              } ${d.date < study.today ? 'opacity-55' : ''}`}
            >
              <span className="text-[10px] text-[var(--ink-muted)]">
                {d.date === study.today ? 'hoje' : formatDay(d.date, { weekday: 'short' })}
              </span>
              <span className="flex items-center gap-0.5 text-sm font-bold text-[var(--ink-primary)]">
                {formatDay(d.date, { day: 'numeric' })}
                {mark && <Flag className="h-3 w-3 text-[var(--accent)]" />}
              </span>
              <span className="flex w-full gap-0.5 px-1">
                {d.blocks.map((b) => (
                  <span
                    key={b.subjectId}
                    className="h-1.5 flex-1 rounded-full"
                    style={{ background: colors[b.subjectId].fill }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-3">
        {day.blocks.map((block) => (
          <Block key={block.subjectId} block={block} isToday={isToday} {...props} />
        ))}
      </div>
    </section>
  );
}

function Block({ block, isToday, ...props }: Props & { block: StudyBlock; isToday: boolean }) {
  const color = props.colors[block.subjectId];
  const running = props.runningId === block.subjectId;
  const studied = isToday ? (props.secondsToday[block.subjectId] ?? 0) / 60 : 0;
  const percent = Math.min(100, (studied / block.minutes) * 100);
  const steps = [
    { label: 'Teoria', minutes: block.steps.theory },
    { label: 'Questões', minutes: block.steps.questions },
    { label: 'Revisão', minutes: block.steps.review },
  ];
  const action =
    'inline-flex items-center gap-1 rounded-xl bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:opacity-85';

  return (
    <article className="overflow-hidden rounded-3xl" style={{ background: color.fill }}>
      <div className="p-4" style={{ color: color.ink }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base leading-tight font-bold">{block.subjectName}</h3>
            <p className="mt-0.5 text-sm">{block.topic}</p>
            {block.weak && (
              <p className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-current px-2 py-0.5 text-[11px] font-semibold">
                <RotateCcw className="h-3 w-3" /> Você errou aqui: hora de reforçar
              </p>
            )}
          </div>
          <p className="shrink-0 text-right text-xl leading-none font-black">
            {block.minutes}
            <span className="block text-[10px] font-medium">minutos</span>
          </p>
        </div>

        <div className="mt-3 flex gap-1.5">
          {steps.map((step) => (
            <span
              key={step.label}
              className="min-w-0 rounded-xl border border-current px-2 py-1.5 text-[11px] leading-tight font-semibold"
              style={{ flexGrow: step.minutes, flexBasis: 70 }}
            >
              {step.label}
              <span className="block font-normal">{step.minutes} min</span>
            </span>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {isToday && (
            <button
              type="button"
              onClick={() => props.onToggleTimer(block.subjectId)}
              className={action}
            >
              {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {running ? 'Pausar' : studied >= 1 ? 'Continuar' : 'Começar'}
            </button>
          )}
          <button type="button" onClick={() => props.onOpenCards(block.subjectId)} className={action}>
            <Layers className="h-3.5 w-3.5" /> Cards
          </button>
          <Link to={lessonLink(block)} className={action}>
            <BookOpen className="h-3.5 w-3.5" /> Aula
          </Link>
          <Link to={`/prova/${props.study.nextExam.slotId}`} className={action}>
            <FileCheck2 className="h-3.5 w-3.5" /> Questões
          </Link>
        </div>
      </div>

      {isToday && (
        <div
          role="progressbar"
          aria-label={`Tempo estudado de ${block.subjectName}`}
          aria-valuemin={0}
          aria-valuemax={block.minutes}
          aria-valuenow={Math.min(block.minutes, Math.floor(studied))}
          className="h-2 bg-black/20"
        >
          <div
            className="h-full transition-all"
            style={{ width: `${percent}%`, background: color.ink }}
          />
        </div>
      )}
    </article>
  );
}
