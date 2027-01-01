import { useEffect, useRef, type RefObject } from 'react';

type Point = [number, number];

/** Linha por pontos, com os cantos arredondados. */
function rounded(points: Point[], radius: number) {
  let d = `M${points[0].join(' ')}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const before = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const after = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const r = Math.min(radius, before / 2, after / 2);
    const from = [b[0] + ((a[0] - b[0]) * r) / before, b[1] + ((a[1] - b[1]) * r) / before];
    const to = [b[0] + ((c[0] - b[0]) * r) / after, b[1] + ((c[1] - b[1]) * r) / after];
    d += `L${from.join(' ')}Q${b.join(' ')} ${to.join(' ')}`;
  }
  return `${d}L${points[points.length - 1].join(' ')}`;
}

/**
 * A linha de luz que sai da figura e atravessa a página. Cada seção marca por onde ela passa com
 * `data-thread`: o topo da questão, a linha do plano, a régua do jornal e o gráfico.
 */
export function Thread({
  page,
  chart,
}: {
  page: RefObject<HTMLDivElement | null>;
  chart: number[];
}) {
  const svg = useRef<SVGSVGElement>(null);
  const line = useRef<SVGPathElement>(null);
  const track = useRef<SVGPathElement>(null);
  const branches = useRef<SVGPathElement>(null);

  useEffect(() => {
    const root = page.current;
    if (!root || !svg.current || !line.current || !track.current || !branches.current) return;
    const [canvas, path, base, split] = [
      svg.current,
      line.current,
      track.current,
      branches.current,
    ];
    // Até que altura da página cada trecho da linha chega.
    let reach: Array<{ at: number; y: number }> = [];
    let total = 0;
    let frame = 0;

    const draw = () => {
      frame = 0;
      const limit = window.innerHeight * 0.72 - root.getBoundingClientRect().top;
      const last = reach.filter((p) => p.y <= limit).pop();
      path.style.strokeDashoffset = String(total - (last?.at ?? 0));
    };

    const measure = () => {
      const origin = root.getBoundingClientRect();
      const box = (name: string) => {
        const r = root.querySelector(`[data-thread="${name}"]`)!.getBoundingClientRect();
        return {
          left: r.left - origin.left,
          right: r.right - origin.left,
          top: r.top - origin.top,
          bottom: r.bottom - origin.top,
          x: r.left - origin.left + r.width / 2,
          y: r.top - origin.top + r.height / 2,
        };
      };
      const [start, focus, plan, journal, graph, end] = [
        'start',
        'focus',
        'plan',
        'journal',
        'chart',
        'end',
      ].map(box);
      const width = origin.width;
      // A linha desce pelas margens, fora do texto.
      const gap = Math.max(8, Math.min(56, (width - (journal.right - journal.left)) / 4));
      const right = Math.min(width - 6, Math.max(focus.right, journal.right) + gap);
      const left = Math.max(6, journal.left - gap);

      const curve: Point[] = chart.map((value, i) => [
        graph.left + ((graph.right - graph.left) * i) / (chart.length - 1),
        graph.bottom - (graph.bottom - graph.top) * value,
      ]);

      const d = rounded(
        [
          [start.x, start.y],
          [start.x, start.y + 48],
          [right, start.y + 48],
          [right, focus.top],
          [left, focus.top],
          [left, plan.y],
          [right, plan.y],
          [right, journal.y],
          [left, journal.y],
          [left, curve[0][1]],
          ...curve,
          [graph.right + Math.min(gap, 36), curve[curve.length - 1][1]],
          [graph.right + Math.min(gap, 36), end.top - 48],
          [end.x, end.top - 48],
          [end.x, end.top],
        ],
        22
      );
      canvas.setAttribute('viewBox', `0 0 ${width} ${origin.height}`);
      canvas.style.height = `${origin.height}px`;
      path.setAttribute('d', d);
      base.setAttribute('d', d);
      split.setAttribute(
        'd',
        [...root.querySelectorAll('[data-branch]')]
          .map((el) => {
            const r = el.getBoundingClientRect();
            const [x, y] = [r.left - origin.left, r.top - origin.top];
            return r.width > r.height ? `M${x} ${y}h${r.width}` : `M${x} ${y}v${r.height}`;
          })
          .join('')
      );

      total = path.getTotalLength();
      let lowest = 0;
      reach = Array.from({ length: 241 }, (_, i) => {
        const at = (total * i) / 240;
        lowest = Math.max(lowest, path.getPointAtLength(at).y);
        return { at, y: lowest };
      });
      path.style.strokeDasharray = `${total}`;
      draw();
    };

    const onScroll = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    // As divisões do jornal entram com um deslocamento: mede de novo quando assentam.
    root.addEventListener('animationend', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      root.removeEventListener('animationend', measure);
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [page, chart]);

  return (
    <svg ref={svg} className="lp-thread" fill="none" aria-hidden="true">
      <path ref={track} className="lp-thread-track" />
      <path ref={branches} className="lp-thread-branch" />
      <path ref={line} className="lp-thread-line" />
    </svg>
  );
}
