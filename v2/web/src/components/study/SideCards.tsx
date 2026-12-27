import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Lightbulb, Pause, Play } from 'lucide-react';
import type { StudyOverview, StudySubject } from '../../types/mvp.ts';
import { TimeBars } from './Charts.tsx';
import { formatDay, formatDuration, type SubjectColor } from './colors.ts';

const CARD = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5';
const TITLE = 'text-sm font-semibold text-[var(--ink-primary)]';

export function Countdown({ study, onEdit }: { study: StudyOverview; onEdit: () => void }) {
  const { nextExam, daysLeft, examDate } = study;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
      <button
        type="button"
        onClick={onEdit}
        className="rounded-3xl bg-[var(--accent)] p-5 text-left text-white transition hover:bg-[var(--accent-hover)]"
      >
        <span className="text-xs font-medium">Prova oficial</span>
        {daysLeft !== null && examDate ? (
          <>
            <span className="mt-1 block text-4xl leading-none font-black">
              {daysLeft === 0 ? 'Hoje' : daysLeft}
              {daysLeft > 0 && (
                <span className="text-base font-semibold"> {daysLeft === 1 ? 'dia' : 'dias'}</span>
              )}
            </span>
            <span className="mt-1.5 block text-xs">
              {formatDay(examDate, { day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
          </>
        ) : (
          <>
            <span className="mt-1 block text-lg leading-tight font-bold">
              {examDate ? 'A data já passou' : 'Definir a data'}
            </span>
            <span className="mt-1.5 block text-xs">O ritmo do plano depende dela.</span>
          </>
        )}
      </button>

      <Link
        to={`/prova/${nextExam.slotId}`}
        className="rounded-3xl border-2 border-[var(--accent)] bg-[var(--surface-card)] p-5 transition hover:bg-[var(--accent-soft)]"
      >
        <span className="text-xs font-medium text-[var(--ink-secondary)]">Próximo teste</span>
        <span className="mt-1 block text-2xl leading-none font-black text-[var(--ink-primary)]">
          {nextExam.days === 0
            ? 'Hoje'
            : `${nextExam.days} ${nextExam.days === 1 ? 'dia' : 'dias'}`}
        </span>
        <span className="mt-1.5 flex items-center gap-1 text-xs text-[var(--ink-secondary)]">
          {nextExam.title} <ArrowRight className="h-3 w-3 shrink-0" />
        </span>
      </Link>
    </div>
  );
}

export function TimerCard(props: {
  study: StudyOverview;
  colors: Record<string, SubjectColor>;
  secondsToday: number;
  subjectSeconds: number;
  subjectId: string;
  running: boolean;
  offline: boolean;
  onToggle: () => void;
}) {
  const { study, secondsToday, subjectId, running } = props;
  const goal = study.dailyMinutes * 60;
  const color = props.colors[subjectId];
  const name = study.subjects.find((s) => s.id === subjectId)?.name;
  const r = 52;
  const length = 2 * Math.PI * r;
  const total = Math.floor(props.subjectSeconds);
  const clock = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');

  return (
    <section className={CARD}>
      <h2 className={TITLE}>Tempo de estudo</h2>
      <div className="mt-3 flex flex-col items-center">
        <div className="relative">
          <svg width={128} height={128} aria-hidden>
            <circle cx={64} cy={64} r={r} fill="none" stroke="var(--surface-subtle)" strokeWidth={10} />
            <circle
              cx={64}
              cy={64}
              r={r}
              fill="none"
              stroke={color.fill}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={length}
              strokeDashoffset={length * (1 - Math.min(1, secondsToday / goal))}
              transform="rotate(-90 64 64)"
            />
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <strong className="text-lg leading-tight text-[var(--ink-primary)] tabular-nums">
              {clock}
            </strong>
            <span className="text-[10px] text-[var(--ink-muted)]">nesta disciplina</span>
          </p>
        </div>
        <p className="mt-2 text-center text-xs font-semibold text-[var(--ink-primary)]">{name}</p>
        <p className="text-xs text-[var(--ink-muted)]">
          Hoje: {formatDuration(secondsToday)} de {formatDuration(goal)}
        </p>
        <button
          type="button"
          onClick={props.onToggle}
          style={{ background: color.fill, color: color.ink }}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold transition hover:opacity-90"
        >
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {running ? 'Pausar' : 'Estudar agora'}
        </button>
        {props.offline && (
          <p role="alert" className="mt-2 text-center text-[11px] text-red-700">
            Sem conexão: o tempo será enviado assim que ela voltar.
          </p>
        )}
      </div>
      <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
        <TimeBars days={study.time.days} goal={goal} />
      </div>
    </section>
  );
}

export function EditalMap(props: {
  study: StudyOverview;
  colors: Record<string, SubjectColor>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { study, colors, selectedId, onSelect } = props;
  return (
    <section className={CARD}>
      <h2 className={TITLE}>Mapa do edital</h2>
      <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
        Cada disciplina tem sua cor em toda a página. Clique para focar nela.
      </p>
      <ul className="mt-3 space-y-1.5">
        {study.subjects.map((s) => {
          const selected = s.id === selectedId;
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(selected ? null : s.id)}
                className={`w-full rounded-2xl border p-2.5 text-left transition ${
                  selected
                    ? 'border-[var(--ink-primary)]'
                    : 'border-transparent hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="flex items-start justify-between gap-2 text-xs">
                  <span className="flex gap-1.5 font-semibold text-[var(--ink-primary)]">
                    <span
                      className="mt-0.5 h-3 w-3 shrink-0 rounded"
                      style={{ background: colors[s.id].fill }}
                    />
                    {s.name}
                  </span>
                  <span className="shrink-0 text-[var(--ink-muted)]">
                    {Math.round(s.weightPercent)}% da prova
                  </span>
                </span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.round((s.mastery ?? 0) * 100)}%`,
                      background: colors[s.id].fill,
                    }}
                  />
                </span>
                <span className="mt-1 block text-[11px] text-[var(--ink-secondary)]">
                  {s.mastery === null ? 'Ainda não medida' : `Domínio ${Math.round(s.mastery * 100)}%`}
                  {s.needsReview && ' • revisar'}
                  {s.cards.due > 0 && ` • ${s.cards.due} cards`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Corrections(props: {
  items: StudyOverview['corrections'];
  colors: Record<string, SubjectColor>;
  reviewedIds: string[];
  onReviewed: (questionId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const pending = props.items.filter((c) => c.statement && !props.reviewedIds.includes(c.questionId));
  const item = pending[0];

  return (
    <section className={CARD}>
      <div className="flex items-baseline justify-between">
        <h2 className={TITLE}>Correções</h2>
        <Link to="/caderno-de-erros" className="text-[11px] font-semibold text-[var(--accent)]">
          Ver caderno
        </Link>
      </div>
      {!item ? (
        <p className="mt-2 text-xs text-[var(--ink-muted)]">
          Nenhum erro pendente. Os próximos aparecem aqui depois de cada prova.
        </p>
      ) : (
        <div
          className="mt-3 border-l-4 pl-3"
          style={{ borderColor: props.colors[item.subjectId]?.fill }}
        >
          <p className="text-[11px] font-semibold text-[var(--ink-secondary)]">
            {item.subjectName} • {item.badgeLabel}
          </p>
          <p className="mt-1 max-h-40 overflow-y-auto text-xs leading-relaxed whitespace-pre-line text-[var(--ink-primary)]">
            {item.statement}
          </p>
          {open ? (
            <>
              <p className="mt-2 rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-900">
                {item.correctAnswer}
              </p>
              {item.commentary && (
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {item.commentary}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  props.onReviewed(item.questionId);
                }}
                className="mt-3 inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white"
              >
                <Check className="h-3.5 w-3.5" /> Entendi, próxima
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white"
            >
              Ver a resposta certa
            </button>
          )}
          <p className="mt-2 text-[11px] text-[var(--ink-muted)]">{pending.length} para corrigir</p>
        </div>
      )}
    </section>
  );
}

/** Sugestões calculadas do momento do aluno, seguidas das dicas da fase. */
export function Suggestions(props: {
  study: StudyOverview;
  onFocus: (subject: StudySubject) => void;
}) {
  const { study, onFocus } = props;
  const [tip, setTip] = useState(0);
  const review = study.subjects.find((s) => s.needsReview);
  const unseen = study.subjects.find((s) => s.mastery === null);
  const weakest = [...study.subjects]
    .filter((s) => s.mastery !== null)
    .sort((a, b) => b.weightPercent * (1 - b.mastery!) - a.weightPercent * (1 - a.mastery!))[0];

  const ideas = [
    review && { subject: review, text: `Revise ${review.name}: sua memória está caindo.` },
    weakest && {
      subject: weakest,
      text: `Mais pontos a ganhar em ${weakest.name}: vale ${Math.round(weakest.weightPercent)}% e seu domínio é ${Math.round(weakest.mastery! * 100)}%.`,
    },
    unseen && { subject: unseen, text: `Você ainda não respondeu questões de ${unseen.name}.` },
  ].filter((idea) => !!idea);
  const unique = ideas.filter(
    (idea, i) => ideas.findIndex((o) => o.subject.id === idea.subject.id) === i
  );

  return (
    <section className={CARD}>
      <h2 className={TITLE}>Sugestões para você</h2>
      <ul className="mt-3 space-y-2">
        {unique.map((idea) => (
          <li key={idea.subject.id}>
            <button
              type="button"
              onClick={() => onFocus(idea.subject)}
              className="w-full rounded-2xl bg-[var(--surface-subtle)] p-3 text-left text-xs text-[var(--ink-primary)] transition hover:bg-[var(--accent-soft)]"
            >
              {idea.text}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setTip((n) => (n + 1) % study.phase.tips.length)}
        className="mt-2 flex w-full gap-2 rounded-2xl bg-amber-100 p-3 text-left text-xs text-amber-950 transition hover:bg-amber-200"
      >
        <Lightbulb className="h-4 w-4 shrink-0" />
        <span>
          {study.phase.tips[tip % study.phase.tips.length]}
          <span className="mt-1 block text-[11px] text-amber-900">Clique para outra dica</span>
        </span>
      </button>
    </section>
  );
}
