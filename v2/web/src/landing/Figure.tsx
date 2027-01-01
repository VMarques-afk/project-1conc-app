import type { ReactNode } from 'react';
import { SCENARIOS, type FigureId, type Scenario } from './scenarios.ts';

/** Traço de luz: um halo largo, um médio e o fio claro por cima. */
function Light({ d, tone = 'a', w = 1.4 }: { d: string; tone?: 'a' | 'b'; w?: number }) {
  return (
    <g className={`lp-light lp-tone-${tone}`}>
      <path d={d} strokeWidth={w * 9} opacity={0.07} />
      <path d={d} strokeWidth={w * 3.5} opacity={0.2} />
      <path d={d} strokeWidth={w} />
    </g>
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const f = (n: number) => n.toFixed(1);

/** Fios que escorrem do desenho para a seção seguinte. */
const falling = (x0: number, spread: number, count: number, top: number) =>
  range(count)
    .map((i) => {
      const k = i - (count - 1) / 2;
      const x = x0 + k * 7;
      const end = x0 + k * spread;
      return `M${f(x)} ${top}C${f(x)} ${top + 150} ${f(end)} ${top + 120} ${f(end + k * 6)} 900`;
    })
    .join('');

function Justice() {
  const column = (x: number, w: number, top: number, bottom: number) =>
    range(6)
      .map((i) => `M${f(x - w / 2 + (w / 5) * i)} ${top}V${bottom}`)
      .join('') +
    `M${x - w / 2 - 12} ${top}H${x + w / 2 + 12}M${x - w / 2 - 6} ${top - 10}H${x + w / 2 + 6}` +
    `M${x - w / 2 - 12} ${bottom}H${x + w / 2 + 12}M${x - w / 2 - 18} ${bottom + 12}H${x + w / 2 + 18}`;
  const pan = (x: number, y: number) =>
    `M${x} ${y}L${x - 62} ${y + 150}M${x} ${y}L${x + 62} ${y + 150}M${x} ${y}V${y + 150}` +
    `M${x - 74} ${y + 150}H${x + 74}C${x + 62} ${y + 200} ${x - 62} ${y + 200} ${x - 74} ${y + 150}`;
  return (
    <>
      <g opacity={0.35}>
        <Light d={column(70, 62, 250, 620) + column(530, 62, 250, 620)} w={0.9} />
      </g>
      <g opacity={0.5}>
        <Light d="M20 236L300 96L580 236Z M70 226L300 112L530 226" w={0.9} tone="b" />
      </g>
      <Light d={falling(300, 46, 13, 640)} tone="b" w={0.9} />
      <Light
        d={range(5)
          .map((i) => `M${288 + i * 6} 196V640`)
          .join('')}
        w={1}
      />
      <Light d="M252 640H348M240 654H360" />
      <g className="lp-sway">
        <Light d="M130 236C200 190 260 206 300 190C340 206 400 190 470 236" w={2} />
        <Light d={pan(130, 236) + pan(470, 236)} w={1.3} />
      </g>
      <Light d="M300 190m-14 0a14 14 0 1 0 28 0a14 14 0 1 0 -28 0M300 176V150" w={1.6} />
    </>
  );
}

function Highway() {
  // Os rastros saem do mesmo ponto no horizonte e abrem na direção de quem olha.
  const trail = (end: number, bend: number) =>
    `M372 214C${f(330 + bend)} 300 ${f(150 + bend + end * 0.35)} 430 ${f(end)} 900`;
  return (
    <>
      <g opacity={0.5}>
        <Light
          d="M0 222C70 190 120 176 190 196S300 170 372 206S500 160 600 200M0 240C120 214 240 220 372 214S520 196 600 216"
          tone="b"
          w={0.8}
        />
      </g>
      <g className="lp-dots lp-tone-b" opacity={0.7}>
        {range(26).map((i) => (
          <circle key={i} cx={(i * 97) % 600} cy={(i * 53) % 165} r={0.8 + (i % 3) * 0.5} />
        ))}
      </g>
      <g opacity={0.45}>
        <Light d={trail(-330, -70) + trail(760, 210)} w={1} tone="b" />
      </g>
      <Light
        d={range(6)
          .map((i) => trail(-250 + i * 48, -48 + i * 13))
          .join('')}
        tone="b"
        w={1.2}
      />
      <Light
        d={range(7)
          .map((i) => trail(330 + i * 52, 78 + i * 15))
          .join('')}
        w={1.4}
      />
      <g className="lp-flow lp-tone-a">
        {range(4).map((i) => (
          <path key={i} d={trail(356 + i * 90, 86 + i * 26)} strokeWidth={3} />
        ))}
      </g>
      <g className="lp-flow lp-tone-b" style={{ animationDirection: 'reverse' }}>
        {range(3).map((i) => (
          <path key={i} d={trail(-226 + i * 96, -42 + i * 26)} strokeWidth={2.6} />
        ))}
      </g>
      <g className="lp-dash lp-tone-a">
        <path d={trail(150, 30)} strokeWidth={3} />
      </g>
    </>
  );
}

function Fingerprint() {
  // Arcos concêntricos que terminam num contorno oval, como as cristas de uma digital.
  const ridge = (i: number) => {
    const rx = 13 + i * 13.5;
    const cy = 300;
    const reach = 262 * Math.sqrt(1 - (rx / 200) ** 2);
    const [left, right] = [300 - rx, 300 + rx];
    const [low, high] = [cy + reach - (i % 3) * 16, cy + reach - ((i + 1) % 3) * 16];
    const bend = (rx / 200) ** 2 * 16;
    return (
      `M${f(left + bend + 9)} ${f(low)}C${f(left + 2)} ${f(cy + reach * 0.6)} ${f(left)} ${f(cy + reach * 0.3)} ${f(left)} ${cy}` +
      `A${f(rx)} ${f(18 + i * 16.5)} 0 0 1 ${f(right)} ${cy}` +
      `C${f(right)} ${f(cy + reach * 0.3)} ${f(right)} ${f(cy + reach * 0.6)} ${f(right - bend + 9)} ${f(high)}`
    );
  };
  const nodes: Array<[number, number]> = [
    [70, 130],
    [150, 52],
    [452, 60],
    [548, 170],
    [566, 372],
    [500, 560],
    [92, 560],
    [34, 372],
    [300, 640],
  ];
  const links: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 8],
    [8, 6],
    [6, 7],
    [7, 0],
    [1, 3],
    [6, 5],
  ];
  return (
    <>
      <g opacity={0.45}>
        <Light
          d={links.map(([a, b]) => `M${nodes[a].join(' ')}L${nodes[b].join(' ')}`).join('')}
          tone="b"
          w={0.7}
        />
      </g>
      <Light d={range(13).map(ridge).join('')} w={2} />
      <Light d="M300 296C300 380 304 460 308 560" w={2} />
      <Light d={falling(300, 52, 11, 600)} tone="b" w={0.8} />
      <g className="lp-dots lp-tone-a">
        {nodes.map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r={13} opacity={0.14} />
            <circle cx={x} cy={y} r={4} />
          </g>
        ))}
      </g>
    </>
  );
}

function Bank() {
  const columns = range(6)
    .map((i) => {
      const x = 96 + i * 81.6;
      return (
        [-13, -5, 5, 13].map((d) => `M${f(x + d)} 262V500`).join('') +
        `M${f(x - 20)} 262H${f(x + 20)}M${f(x - 20)} 500H${f(x + 20)}`
      );
    })
    .join('');
  const bars = [60, 84, 72, 110, 98, 140, 128, 176, 200, 230];
  return (
    <>
      <Light d="M44 220L300 84L556 220ZM96 208L300 102L504 208" w={1.5} />
      <Light d="M44 236H556M56 250H544M50 512H550M34 528H566M18 544H582" w={1.2} />
      <g opacity={0.75}>
        <Light d={columns} w={1} />
      </g>
      <Light d="M300 176m-22 0a22 22 0 1 0 44 0a22 22 0 1 0 -44 0" tone="b" w={1.4} />
      <g className="lp-tone-b lp-dots" opacity={0.22}>
        {bars.map((h, i) => (
          <rect key={i} x={40 + i * 54} y={800 - h} width={22} height={h} rx={4} />
        ))}
      </g>
      <Light
        d="M20 740L74 700L128 716L182 662L236 676L290 612L344 628L398 566L452 548L506 482L590 420"
        tone="b"
        w={2.4}
      />
      <Light d={falling(300, 54, 11, 548)} w={0.7} />
    </>
  );
}

function Network() {
  // Posições espalhadas de forma fixa: o desenho é sempre o mesmo.
  const nodes = range(34).map((i) => {
    const angle = i * 2.39996;
    const radius = 44 * Math.sqrt(i + 0.4);
    return [300 + Math.cos(angle) * radius * 1.06, 300 + Math.sin(angle) * radius] as const;
  });
  const links = nodes.flatMap(([x, y], i) =>
    nodes
      .slice(i + 1)
      .flatMap(([a, b]) =>
        Math.hypot(a - x, b - y) < 88 ? [`M${f(x)} ${f(y)}L${f(a)} ${f(b)}`] : []
      )
  );
  const stream = (i: number) => {
    const x = 120 + i * 40;
    return `M${x} ${430 + Math.abs(i - 4.5) * -12}C${x} 620 ${f(300 + (i - 4.5) * 64)} 640 ${f(300 + (i - 4.5) * 70)} 900`;
  };
  return (
    <>
      <g opacity={0.7}>
        <Light d={links.join('')} tone="b" w={0.8} />
      </g>
      <Light d={range(10).map(stream).join('')} w={0.8} />
      <g className="lp-flow lp-tone-a">
        {range(10).map((i) => (
          <path key={i} d={stream(i)} strokeWidth={2.4} />
        ))}
      </g>
      <g className="lp-dots lp-tone-a">
        {nodes.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={i % 5 === 0 ? 17 : 9} opacity={0.13} />
            <circle cx={x} cy={y} r={i % 5 === 0 ? 5.5 : 2.8} />
          </g>
        ))}
      </g>
    </>
  );
}

const FIGURES: Record<FigureId, () => ReactNode> = {
  justica: Justice,
  rodovia: Highway,
  digital: Fingerprint,
  banco: Bank,
  rede: Network,
};

/** Todas ficam prontas na página, para uma se dissolver na outra. É só decoração. */
export function Figures({ scenario }: { scenario: Scenario }) {
  return (
    <div className="lp-stage" aria-hidden="true">
      <div className="lp-halo" />
      {SCENARIOS.map((s) => {
        const Drawing = FIGURES[s.figure];
        return (
          <div key={s.id} className="lp-figure" data-active={s.id === scenario.id}>
            {s.photo && s.id === scenario.id && <img src={s.photo} alt="" className="lp-photo" />}
            <svg viewBox="0 0 600 900" fill="none">
              <Drawing />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
