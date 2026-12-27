import type { ReactNode } from 'react';
import {
  ArrowDown, Atom, BadgeCheck, Banknote, BookOpen, Building2, Calculator, Calendar, Car,
  ChartColumn, Check, CircleAlert, Clock, Cloud, Cog, Database, FileText, Flag, Globe, House, Key,
  Landmark, Leaf, Lightbulb, Lock, Mail, MessagesSquare, Monitor, Network, Pencil, Scale, Search,
  Shield, Smartphone, Star, Target, Users, X, Zap, type LucideIcon,
} from 'lucide-react';
import type { BookFigure, FigureItem, FigurePerson } from '../../../types/school.ts';
import { Person } from './drawings.tsx';

const ICONS: Record<string, LucideIcon> = {
  livro: BookOpen, lei: Landmark, balanca: Scale, escudo: Shield, cadeado: Lock, chave: Key,
  alerta: CircleAlert, certo: Check, errado: X, documento: FileText, assinatura: BadgeCheck,
  dinheiro: Banknote, grafico: ChartColumn, calculadora: Calculator, calendario: Calendar,
  relogio: Clock, computador: Monitor, rede: Network, nuvem: Cloud, banco_de_dados: Database,
  celular: Smartphone, email: Mail, predio: Building2, casa: House, cidade: Building2, carro: Car,
  placa: CircleAlert, pessoas: Users, conversa: MessagesSquare, lupa: Search, ideia: Lightbulb,
  alvo: Target, engrenagem: Cog, mundo: Globe, planta: Leaf, atomo: Atom, energia: Zap,
  lapis: Pencil, bandeira: Flag, estrela: Star,
};

// Cores de caderno: fundo claro, traço e texto com contraste.
const COLORS = [
  { soft: '#e0f2fe', line: '#0369a1' },
  { soft: '#fef3c7', line: '#92400e' },
  { soft: '#dcfce7', line: '#166534' },
  { soft: '#fce7f3', line: '#9d174d' },
  { soft: '#ede9fe', line: '#5b21b6' },
  { soft: '#ffedd5', line: '#9a3412' },
];
const color = (i: number) => COLORS[i % COLORS.length];

function Badge({ item, index, size = 'h-14 w-14' }: { item: FigureItem; index: number; size?: string }) {
  const Icon = ICONS[item.icon] ?? BookOpen;
  const { soft, line } = color(index);
  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center rounded-2xl border-2`}
      style={{ background: soft, borderColor: line, color: line }}
    >
      <Icon className="h-1/2 w-1/2" aria-hidden />
    </span>
  );
}

function Words({ item }: { item: FigureItem }) {
  return (
    <span className="min-w-0">
      <span className="block text-sm font-bold text-[var(--ink-primary)]">{item.label}</span>
      <span className="block text-sm leading-snug text-[var(--ink-secondary)]">{item.text}</span>
    </span>
  );
}

function Flow({ items }: { items: FigureItem[] }) {
  return (
    <ol>
      {items.map((item, i) => (
        <li key={`${i}-${item.label}`}>
          <div
            className="flex items-center gap-4 rounded-2xl px-4 py-3"
            style={{ background: color(i).soft }}
          >
            <Badge item={item} index={i} size="h-12 w-12" />
            <Words item={{ ...item, label: `${i + 1}. ${item.label}` }} />
          </div>
          {i < items.length - 1 && (
            <ArrowDown aria-hidden className="mx-auto my-1 h-6 w-6 text-[var(--ink-muted)]" />
          )}
        </li>
      ))}
    </ol>
  );
}

function Sides({ items }: { items: FigureItem[] }) {
  return (
    <ul className={`grid gap-3 ${items.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      {items.map((item, i) => (
        <li
          key={`${i}-${item.label}`}
          className="flex flex-col items-center gap-3 rounded-2xl border-2 p-4 text-center"
          style={{ background: color(i).soft, borderColor: color(i).line }}
        >
          <Badge item={item} index={i} />
          <Words item={item} />
        </li>
      ))}
    </ul>
  );
}

/** Ciclo (setas em volta) ou mapa (raios a partir do centro), com a legenda ao lado. */
function Ring({ items, title, spokes }: { items: FigureItem[]; title: string; spokes: boolean }) {
  const at = (step: number, radius: number) => {
    const angle = (step / items.length) * 2 * Math.PI - Math.PI / 2;
    return { x: 150 + radius * Math.cos(angle), y: 150 + radius * Math.sin(angle) };
  };
  return (
    <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
      <svg viewBox="0 0 300 300" className="mx-auto w-full max-w-60" aria-hidden>
        {!spokes && (
          <circle cx="150" cy="150" r="105" fill="none" stroke="#94a3b8" strokeWidth="4" strokeDasharray="3 10" strokeLinecap="round" />
        )}
        {items.map((item, i) => {
          const p = at(i, 105);
          const half = at(i + 0.5, 105);
          const turn = ((i + 0.5) / items.length) * 360;
          const Icon = ICONS[item.icon] ?? BookOpen;
          return (
            <g key={`${i}-${item.label}`}>
              {spokes ? (
                <line x1="150" y1="150" x2={p.x} y2={p.y} stroke={color(i).line} strokeWidth="4" />
              ) : (
                <path d="M-8-9L8 0-8 9z" fill="#64748b" transform={`translate(${half.x} ${half.y}) rotate(${turn})`} />
              )}
              <circle cx={p.x} cy={p.y} r="35" fill={color(i).soft} stroke={color(i).line} strokeWidth="4" />
              <Icon x={p.x - 17} y={p.y - 17} width={34} height={34} color={color(i).line} />
            </g>
          );
        })}
        {spokes && (
          <g>
            <circle cx="150" cy="150" r="42" fill="var(--accent)" />
            <Lightbulb x={129} y={129} width={42} height={42} color="#fff" />
          </g>
        )}
      </svg>
      <div>
        {spokes && <p className="mb-3 text-sm font-bold text-[var(--accent)]">{title}</p>}
        <ol className="space-y-3">
          {items.map((item, i) => (
            <li key={`${i}-${item.label}`} className="flex items-start gap-3">
              <Badge item={item} index={i} size="h-9 w-9" />
              <Words item={spokes ? item : { ...item, label: `${i + 1}. ${item.label}` }} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Timeline({ items }: { items: FigureItem[] }) {
  return (
    <ol className="relative space-y-5 before:absolute before:top-3 before:bottom-3 before:left-[1.35rem] before:w-1 before:rounded-full before:bg-[var(--border-strong)]">
      {items.map((item, i) => (
        <li key={`${i}-${item.label}`} className="relative flex items-center gap-4">
          <Badge item={item} index={i} size="h-12 w-12" />
          <Words item={item} />
        </li>
      ))}
    </ol>
  );
}

function Pyramid({ items }: { items: FigureItem[] }) {
  const height = 210;
  const step = height / items.length;
  const half = (y: number) => (y / height) * 140;
  return (
    <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
      <svg viewBox="0 0 300 220" className="mx-auto w-full max-w-60" aria-hidden>
        {items.map((item, i) => {
          const top = i * step + 5;
          const bottom = top + step - 5;
          const a = half(top - 5);
          const b = half(bottom - 5);
          return (
            <g key={`${i}-${item.label}`}>
              <path
                d={`M${150 - a} ${top}L${150 + a} ${top}L${150 + b} ${bottom}L${150 - b} ${bottom}z`}
                fill={color(i).soft}
                stroke={color(i).line}
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <text x="150" y={i === 0 ? bottom - 7 : (top + bottom) / 2 + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill={color(i).line}>
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <ol className="space-y-3">
        {items.map((item, i) => (
          <li key={`${i}-${item.label}`} className="flex items-start gap-3">
            <Badge item={item} index={i} size="h-9 w-9" />
            <Words item={{ ...item, label: `${i + 1}. ${item.label}` }} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Scene({ items }: { items: FigureItem[] }) {
  return (
    <ol className="space-y-4">
      {items.map((item, i) => {
        const right = i % 2 === 1;
        return (
          <li key={`${i}-${item.label}`} className={`flex items-end gap-3 ${right ? 'flex-row-reverse' : ''}`}>
            <span className="w-20 shrink-0 text-center">
              <Person role={item.icon as FigurePerson} className="mx-auto h-16 w-16" />
              <span className="mt-1 block text-xs font-semibold break-words text-[var(--ink-secondary)]">
                {item.label}
              </span>
            </span>
            <p
              className={`mb-6 max-w-md rounded-2xl border-2 px-4 py-3 text-sm leading-relaxed text-[var(--ink-primary)] ${
                right ? 'rounded-br-none' : 'rounded-bl-none'
              }`}
              style={{ background: color(i).soft, borderColor: color(i).line }}
            >
              {item.text}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** Ilustração da página: a IA escolhe o tipo e o conteúdo, e o desenho é feito aqui. */
export function Figure({ figure, number }: { figure: BookFigure; number: number }) {
  const { items, title } = figure;
  const drawings: Record<BookFigure['type'], ReactNode> = {
    fluxo: <Flow items={items} />,
    ciclo: <Ring items={items} title={title} spokes={false} />,
    mapa: <Ring items={items} title={title} spokes />,
    lados: <Sides items={items} />,
    linha_do_tempo: <Timeline items={items} />,
    piramide: <Pyramid items={items} />,
    cena: <Scene items={items} />,
  };
  return (
    <figure className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] p-4 sm:p-6">
      {drawings[figure.type]}
      <figcaption className="mt-5 text-center text-xs text-[var(--ink-secondary)]">
        <strong>Figura {number}.</strong> {title}
      </figcaption>
    </figure>
  );
}
