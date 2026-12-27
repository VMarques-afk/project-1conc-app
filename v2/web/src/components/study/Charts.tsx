import { useLayoutEffect, useRef, useState } from 'react';
import type { StudyOverview, StudySubject } from '../../types/mvp.ts';
import { formatDay, formatDuration, type SubjectColor } from './colors.ts';

const HEIGHT = 210;
const PAD = { top: 16, right: 44, bottom: 26, left: 36 };
const GRID = 'var(--border-subtle)';
const MUTED = 'var(--ink-muted)';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function Frame(props: { width: number; label: string; children: React.ReactNode } & Pointer) {
  const { width, label, children, onMove, onLeave } = props;
  const y = scaleY;
  return (
    <svg
      width={width}
      height={HEIGHT}
      role="img"
      aria-label={label}
      onPointerMove={(e) => onMove(e.clientX - e.currentTarget.getBoundingClientRect().left)}
      onPointerLeave={onLeave}
    >
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
          <text x={PAD.left - 6} y={y(tick) + 3} textAnchor="end" fontSize={10} fill={MUTED}>
            {tick}%
          </text>
        </g>
      ))}
      {children}
    </svg>
  );
}

interface Pointer {
  onMove: (x: number) => void;
  onLeave: () => void;
}

const scaleY = (percent: number) =>
  PAD.top + (1 - percent / 100) * (HEIGHT - PAD.top - PAD.bottom);

const toPath = (points: Array<[number, number]>) =>
  points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');

/** Nota de cada prova concluída, na ordem em que foram feitas. */
export function LearningCurve({ history }: { history: StudyOverview['history'] }) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const inner = width - PAD.left - PAD.right;
  const x = (i: number) =>
    PAD.left + (history.length === 1 ? inner / 2 : (i / (history.length - 1)) * inner);
  const points = history.map((h, i): [number, number] => [x(i), scaleY(h.scorePercent)]);
  const last = history.length - 1;
  const shown = history[hover ?? last];

  const onMove = (px: number) =>
    setHover(
      Math.max(0, Math.min(last, Math.round(((px - PAD.left) / Math.max(1, inner)) * last)))
    );

  return (
    <div ref={ref}>
      {history.length === 0 ? (
        <Empty>Faça sua primeira prova para a curva começar.</Empty>
      ) : (
        <>
          <p className="h-9 text-xs text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">{shown.scorePercent}%</strong> em{' '}
            {shown.title}, {new Date(shown.finishedAt).toLocaleDateString('pt-BR')} (
            {shown.correctCount} de {shown.questionCount})
          </p>
          {width > 0 && (
            <Frame
              width={width}
              label="Curva de aprendizado: nota por prova"
              onMove={onMove}
              onLeave={() => setHover(null)}
            >
              {history.length > 1 && (
                <>
                  <path
                    d={`${toPath(points)}L${x(last)},${scaleY(0)}L${x(0)},${scaleY(0)}Z`}
                    fill="var(--accent)"
                    opacity={0.1}
                  />
                  <path
                    d={toPath(points)}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                </>
              )}
              {points.map(([px, py], i) => (
                <circle
                  key={history[i].id}
                  cx={px}
                  cy={py}
                  r={i === (hover ?? last) ? 6 : 4}
                  fill="var(--accent)"
                  stroke="var(--surface-card)"
                  strokeWidth={2}
                />
              ))}
              <text
                x={x(last) + 10}
                y={points[last][1] + 4}
                fontSize={12}
                fontWeight={700}
                fill="var(--ink-primary)"
              >
                {Math.round(history[last].scorePercent)}%
              </text>
              <text x={x(0)} y={HEIGHT - 8} fontSize={10} fill={MUTED} textAnchor="middle">
                {new Date(history[0].finishedAt).toLocaleDateString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                })}
              </text>
              {last > 0 && (
                <text x={x(last)} y={HEIGHT - 8} fontSize={10} fill={MUTED} textAnchor="middle">
                  {new Date(history[last].finishedAt).toLocaleDateString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                  })}
                </text>
              )}
            </Frame>
          )}
          {history.length === 1 && (
            <p className="text-xs text-[var(--ink-muted)]">
              Este é seu ponto de partida. A linha aparece a partir da segunda prova.
            </p>
          )}
          <Table
            head={['Prova', 'Data', 'Nota']}
            rows={history.map((h) => [
              h.title,
              new Date(h.finishedAt).toLocaleDateString('pt-BR'),
              `${h.scorePercent}%`,
            ])}
          />
        </>
      )}
    </div>
  );
}

const FORECAST_DAYS = 14;

/** Quanto o aluno tende a lembrar nos próximos dias se não revisar. */
export function ForgettingCurve(props: {
  subjects: StudySubject[];
  colors: Record<string, SubjectColor>;
  subjectId: string | null;
}) {
  const { ref, width } = useWidth();
  const [day, setDay] = useState<number | null>(null);
  const measured = props.subjects.filter((s) => s.retention !== null && s.stabilityDays);
  const focus =
    measured.find((s) => s.id === props.subjectId) ??
    [...measured].sort((a, b) => a.retention! - b.retention!)[0];
  const inner = width - PAD.left - PAD.right;
  const x = (d: number) => PAD.left + (d / FORECAST_DAYS) * inner;
  const recall = (s: StudySubject, d: number) =>
    100 * s.retention! * Math.exp(-d / s.stabilityDays!);
  const path = (s: StudySubject) =>
    toPath(
      Array.from({ length: FORECAST_DAYS * 2 + 1 }, (_, i): [number, number] => [
        x(i / 2),
        scaleY(recall(s, i / 2)),
      ])
    );
  const shownDay = day ?? 7;

  return (
    <div ref={ref}>
      {!focus ? (
        <Empty>Responda questões destas disciplinas para estimar sua memória.</Empty>
      ) : (
        <>
          <p className="h-9 text-xs text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">{focus.name}</strong>: sem revisar, você
            deve lembrar cerca de{' '}
            <strong className="text-[var(--ink-primary)]">
              {recall(focus, shownDay) < 5
                ? 'menos de 5%'
                : `${Math.round(recall(focus, shownDay))}%`}
            </strong>{' '}
            {shownDay === 0 ? 'hoje' : `em ${shownDay} ${shownDay === 1 ? 'dia' : 'dias'}`}
          </p>
          {width > 0 && (
            <Frame
              width={width}
              label={`Curva de esquecimento de ${focus.name}`}
              onMove={(px) =>
                setDay(
                  Math.max(
                    0,
                    Math.min(
                      FORECAST_DAYS,
                      Math.round(((px - PAD.left) / Math.max(1, inner)) * FORECAST_DAYS)
                    )
                  )
                )
              }
              onLeave={() => setDay(null)}
            >
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={scaleY(75)}
                y2={scaleY(75)}
                stroke="var(--ink-secondary)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <text
                x={width - PAD.right}
                y={scaleY(75) - 5}
                fontSize={10}
                textAnchor="end"
                fill="var(--ink-secondary)"
              >
                Hora de revisar: 75%
              </text>
              {measured
                .filter((s) => s.id !== focus.id)
                .map((s) => (
                  <path key={s.id} d={path(s)} fill="none" stroke="var(--border-strong)" strokeWidth={2} />
                ))}
              <path
                d={path(focus)}
                fill="none"
                stroke={props.colors[focus.id].fill}
                strokeWidth={3}
                strokeLinecap="round"
              />
              <circle
                cx={x(shownDay)}
                cy={scaleY(recall(focus, shownDay))}
                r={5}
                fill={props.colors[focus.id].fill}
                stroke="var(--surface-card)"
                strokeWidth={2}
              />
              {[0, 7, 14].map((d) => (
                <text
                  key={d}
                  x={x(d)}
                  y={HEIGHT - 8}
                  fontSize={10}
                  fill={MUTED}
                  textAnchor="middle"
                >
                  {d === 0 ? 'hoje' : `${d} dias`}
                </text>
              ))}
            </Frame>
          )}
          <p className="text-xs text-[var(--ink-muted)]">
            Estimativa pelas suas respostas. As linhas cinza são as outras disciplinas: clique em uma
            no mapa do edital para destacá-la.
          </p>
          <Table
            head={['Disciplina', 'Hoje', 'Em 7 dias', 'Em 14 dias']}
            rows={measured.map((s) => [
              s.name,
              ...[0, 7, 14].map((d) => `${Math.round(recall(s, d))}%`),
            ])}
          />
        </>
      )}
    </div>
  );
}

const BARS_HEIGHT = 84;

/** Tempo estudado nos últimos 14 dias, com a meta diária. */
export function TimeBars({ days, goal }: { days: StudyOverview['time']['days']; goal: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(goal * 1.15, ...days.map((d) => d.seconds));
  const shown = days[hover ?? days.length - 1];

  return (
    <div>
      <p className="text-xs text-[var(--ink-secondary)]">
        {formatDay(shown.date, { weekday: 'short', day: '2-digit', month: '2-digit' })}:{' '}
        <strong className="text-[var(--ink-primary)]">{formatDuration(shown.seconds)}</strong>
      </p>
      <div
        className="relative mt-2 flex items-end border-b border-[var(--border-strong)]"
        style={{ height: BARS_HEIGHT }}
        onPointerLeave={() => setHover(null)}
      >
        <span
          className="absolute inset-x-0 border-t-[1.5px] border-dashed border-[var(--ink-secondary)]"
          style={{ bottom: (goal / max) * BARS_HEIGHT }}
        />
        {days.map((d, i) => (
          <span
            key={d.date}
            onPointerEnter={() => setHover(i)}
            className="relative flex h-full flex-1 items-end px-px"
          >
            <span
              className="w-full rounded-t"
              style={{
                height: d.seconds > 0 ? Math.max(3, (d.seconds / max) * BARS_HEIGHT) : 0,
                background: 'var(--accent)',
                opacity: hover === null || hover === i ? 1 : 0.45,
              }}
            />
          </span>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-[10px] text-[var(--ink-muted)]">
        <span>14 dias atrás</span>
        <span>meta: {formatDuration(goal)}</span>
        <span>hoje</span>
      </p>
      <Table
        head={['Dia', 'Tempo']}
        rows={days.map((d) => [
          formatDay(d.date, { day: '2-digit', month: '2-digit' }),
          formatDuration(d.seconds),
        ])}
      />
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex h-40 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] px-6 text-center text-sm text-[var(--ink-muted)]">
      {children}
    </p>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-2 text-xs text-[var(--ink-secondary)]">
      <summary className="cursor-pointer text-[11px] text-[var(--ink-muted)]">Ver em tabela</summary>
      <table className="mt-2 w-full text-left tabular-nums">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="pb-1 font-medium text-[var(--ink-muted)]">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-[var(--border-subtle)]">
              {row.map((cell, j) => (
                <td key={j} className="py-1 pr-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
