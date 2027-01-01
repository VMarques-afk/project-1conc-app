import { useEffect, useRef, type CSSProperties } from 'react';
import { Figures } from '../../landing/Figure.tsx';
import { Thread } from '../../landing/Thread.tsx';
import { useScenario } from '../../landing/useScenario.ts';
import {
  CHART,
  Focus,
  Footer,
  Header,
  Invitation,
  News,
  Opening,
  Progress,
  Studies,
} from '../../landing/sections.tsx';
import '../../styles/landing.css';

/** Rota /: a página assume as cores, a figura e os exemplos do concurso escolhido. */
export function LandingPage() {
  const { scenario, choose } = useScenario();
  const root = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;

    // A seção no meio da tela decide o papel da figura ao fundo.
    const roles = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) el.dataset.stage = (e.target as HTMLElement).dataset.role;
      },
      { rootMargin: '-48% 0px -48% 0px' }
    );
    const cards = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            (e.target as HTMLElement).dataset.reveal = 'in';
            cards.unobserve(e.target);
          }
      },
      { rootMargin: '0px 0px -10% 0px' }
    );
    el.querySelectorAll('[data-role]').forEach((s) => roles.observe(s));
    el.querySelectorAll('[data-reveal]').forEach((c) => cards.observe(c));
    return () => {
      roles.disconnect();
      cards.disconnect();
    };
  }, []);

  const { bg, deep, glow, accent, accent2 } = scenario.colors;
  const colors = {
    '--lp-bg': bg,
    '--lp-deep': deep,
    '--lp-glow': glow,
    '--lp-accent': accent,
    '--lp-accent2': accent2,
  } as CSSProperties;

  return (
    <div ref={root} className="lp" data-stage="abertura" style={colors}>
      <Figures scenario={scenario} />
      <Header />
      <div ref={page} className="lp-page">
        <main>
          <Opening scenario={scenario} choose={choose} />
          <Focus scenario={scenario} />
          <Studies scenario={scenario} />
          <News scenario={scenario} />
          <Progress scenario={scenario} />
          <Invitation scenario={scenario} />
        </main>
        <Thread page={page} chart={CHART} />
      </div>
      <Footer />
    </div>
  );
}
