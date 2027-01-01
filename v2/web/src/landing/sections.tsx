import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, RotateCcw } from 'lucide-react';
import { useStudentSession } from '../context/StudentSessionContext.tsx';
import { SCENARIOS, type Scenario } from './scenarios.ts';

const MENU = [
  ['foco', 'Foco'],
  ['estudos', 'Estudos'],
  ['informativo', 'Informativo'],
  ['evolucao', 'Evolução'],
];

/** Altura de cada ponto do gráfico de exemplo, de 0 a 1. */
export const CHART = [0.16, 0.34, 0.27, 0.52, 0.48, 0.72, 0.88];

interface Props {
  scenario: Scenario;
}

export function Header() {
  const { isAuthenticated } = useStudentSession();
  return (
    <header className="lp-header">
      <div className="lp-pill">
        <Link to="/" className="lp-brand">
          <Compass className="h-5 w-5" aria-hidden="true" /> 1Conc
        </Link>
        <nav aria-label="Seções da página" className="hidden md:flex">
          {MENU.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="lp-navlink">
              {label}
            </a>
          ))}
        </nav>
        <Link to={isAuthenticated ? '/evolucao' : '/login'} className="lp-enter">
          {isAuthenticated ? 'Ir para o painel' : 'Entrar'}
        </Link>
      </div>
    </header>
  );
}

/** Sem conteúdo na área, o convite leva às áreas que já funcionam, e não ao cadastro. */
function MainButton({ scenario }: Props) {
  if (!scenario.area)
    return (
      <a href="#escolha" className="lp-button">
        Ver áreas disponíveis
      </a>
    );
  return (
    <Link to="/login" className="lp-button">
      Começar diagnóstico gratuito <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

/** Reaparece com suavidade quando o concurso muda. */
function Swap({ scenario, children }: Props & { children: ReactNode }) {
  return (
    <div key={scenario.id} className="lp-swap">
      {children}
    </div>
  );
}

function Example({ children = 'Exemplo ilustrativo' }: { children?: string }) {
  return <p className="lp-example">{children}</p>;
}

function Heading({ tag, title, children }: { tag: string; title: string; children: string }) {
  return (
    <div className="max-w-xl" data-reveal>
      <p className="lp-tag">{tag}</p>
      <h2 className="lp-h2">{title}</h2>
      <p className="lp-text">{children}</p>
    </div>
  );
}

export function Opening({ scenario, choose }: Props & { choose: (id: string) => void }) {
  return (
    <section className="lp-section lp-opening" data-role="abertura" aria-labelledby="lp-titulo">
      <div className="lp-opening-text">
        <fieldset id="escolha" className="lp-choice">
          <legend>Qual é o seu concurso?</legend>
          <div className="flex flex-wrap gap-2">
            {SCENARIOS.map((s) => (
              <label key={s.id} className="lp-option">
                <input
                  type="radio"
                  name="concurso"
                  value={s.id}
                  checked={s.id === scenario.id}
                  onChange={() => choose(s.id)}
                />
                <span>
                  {s.label}
                  {!s.area && <small>Em breve</small>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div aria-live="polite">
          <Swap scenario={scenario}>
            <h1 id="lp-titulo" className="lp-h1">
              {scenario.title[0]} <em>{scenario.title[1]}</em>
            </h1>
            <p className="lp-text lp-promise">{scenario.promise}</p>
          </Swap>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <MainButton scenario={scenario} />
          <a href="#foco" className="lp-button lp-button-ghost">
            Ver como funciona
          </a>
        </div>

        <Swap scenario={scenario}>
          <dl className="lp-facts">
            <div>
              <dt>Matérias</dt>
              <dd>{scenario.subjects.join(', ')}</dd>
            </div>
            <div>
              <dt>{scenario.boards.length > 1 ? 'Bancas comuns' : 'Banca comum'}</dt>
              <dd>{scenario.boards.join(', ')}</dd>
            </div>
          </dl>
        </Swap>
      </div>
      <span data-thread="start" className="lp-start" />
    </section>
  );
}

export function Focus({ scenario }: Props) {
  const { question } = scenario;
  return (
    <section id="foco" className="lp-section lp-split" data-role="foco">
      <Heading tag="Foco" title="Na hora da prova, só a prova.">
        O menu some, o tutor fica de fora e o gabarito só aparece no final. Você treina no mesmo
        clima do dia que importa.
      </Heading>
      <div data-thread="focus">
        <div className="lp-glass lp-exam" data-reveal>
          <Swap scenario={scenario}>
            <div className="flex items-center justify-between gap-4">
              <p className="lp-small">{question.subject}</p>
              <Example />
            </div>
            <p className="lp-question">{question.text}</p>
            <ul className="space-y-2.5">
              {question.options.map((option, i) => (
                <li key={option} className="lp-answer">
                  <span aria-hidden="true">
                    {question.options.length === 2 ? option[0] : String.fromCharCode(65 + i)}
                  </span>
                  {option}
                </li>
              ))}
            </ul>
          </Swap>
        </div>
      </div>
    </section>
  );
}

const LEVELS = [
  ['Fundamentos', 'O assunto do zero, uma ideia por página.'],
  ['Aprofundamento', 'As exceções e o porquê das regras.'],
  ['Nível de prova', 'Casos difíceis e pegadinhas.'],
];

function FlipCard({ card }: { card: Scenario['card'] }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button
      type="button"
      className="lp-glass lp-flip"
      data-flipped={flipped}
      onClick={() => setFlipped(!flipped)}
    >
      <span className="lp-small">{flipped ? 'Resposta' : 'Card de revisão'}</span>
      <span key={String(flipped)} className="lp-flip-text lp-swap" aria-live="polite">
        {flipped ? card.back : card.front}
      </span>
      <span className="lp-flip-hint">
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        {flipped ? 'Ver a pergunta' : 'Ver a resposta'}
      </span>
    </button>
  );
}

export function Studies({ scenario }: Props) {
  return (
    <section id="estudos" className="lp-section" data-role="estudos">
      <Heading tag="Estudos" title="Um caminho claro até a prova.">
        O edital vira um plano que cabe no seu tempo. Cada assunto tem capítulos em três níveis e
        cards para não esquecer.
      </Heading>

      <div className="lp-plan-box">
        <span data-thread="plan" className="lp-plan-line" aria-hidden="true" />
        <Swap scenario={scenario}>
          <ol className="lp-plan" aria-label="Exemplo de plano de estudos">
            {[...scenario.plan, 'Prova'].map((step, i) => (
              <li key={step}>
                <span>{i === 3 ? 'Chegada' : `Etapa ${i + 1}`}</span>
                <strong>{step}</strong>
              </li>
            ))}
          </ol>
        </Swap>
      </div>

      <div className="lp-bento">
        <div className="lp-glass" data-reveal>
          <div className="flex items-center justify-between gap-4">
            <p className="lp-small">Capítulo</p>
            <Example />
          </div>
          <Swap scenario={scenario}>
            <h3 className="lp-h3">{scenario.chapter}</h3>
          </Swap>
          <ol className="mt-6 grid gap-5 sm:grid-cols-3">
            {LEVELS.map(([name, text], i) => (
              <li key={name} className="lp-level">
                <span className="lp-bars" aria-hidden="true">
                  {[0, 1, 2].map((n) => (
                    <i key={n} data-on={n <= i} />
                  ))}
                </span>
                <strong>{name}</strong>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </div>
        <div data-reveal>
          <FlipCard key={scenario.id} card={scenario.card} />
        </div>
      </div>
    </section>
  );
}

const COLUMNS = ['Leis', 'Concursos', 'Carreira'];

export function News({ scenario }: Props) {
  return (
    <section id="informativo" className="lp-section" data-role="informativo">
      <Heading tag="Informativo" title="As notícias da sua carreira, num só lugar.">
        Um jornal com leis, decisões e concursos da sua área, direto de agências oficiais de
        notícias.
      </Heading>
      <div className="lp-paper">
        <span data-thread="journal" className="lp-rule" aria-hidden="true" />
        <Swap scenario={scenario}>
          <div className="lp-columns">
            {scenario.journal.map((subject, i) => (
              <article key={subject}>
                {i > 0 && <span data-branch className="lp-divider" aria-hidden="true" />}
                <p className="lp-small">{COLUMNS[i]}</p>
                <h3 className="lp-headline">{subject}</h3>
                <span className="lp-lines" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </article>
            ))}
          </div>
        </Swap>
        <Example>Exemplos de assuntos, não notícias reais</Example>
      </div>
    </section>
  );
}

export function Progress({ scenario }: Props) {
  const { review } = scenario;
  return (
    <section id="evolucao" className="lp-section lp-split lp-split-wide" data-role="evolucao">
      <div>
        <Heading tag="Evolução" title="Errou? Vira revisão.">
          Depois da prova, cada erro vai para o seu caderno, com a explicação. Você revisa, refaz e
          acompanha o resultado.
        </Heading>
        <div className="lp-glass mt-8" data-reveal>
          <Swap scenario={scenario}>
            <p className="lp-small">{review.subject}</p>
            <dl className="lp-review">
              <dt>O erro</dt>
              <dd>{review.mistake}</dd>
              <dt>A revisão</dt>
              <dd>{review.action}</dd>
            </dl>
          </Swap>
        </div>
      </div>
      <figure className="lp-chart">
        <div className="lp-chart-area" data-thread="chart" aria-hidden="true" />
        <figcaption>
          <span>Primeira prova</span>
          <span>Última prova</span>
        </figcaption>
        <Example>Gráfico ilustrativo, sem dados de alunos</Example>
      </figure>
    </section>
  );
}

export function Invitation({ scenario }: Props) {
  return (
    <section className="lp-section" data-role="convite">
      <div className="lp-glass lp-invite" data-thread="end">
        <h2 className="lp-h2">
          {scenario.area ? 'Descubra por onde começar.' : 'Esta área ainda está a caminho.'}
        </h2>
        <p className="lp-text mx-auto max-w-lg">
          {scenario.area
            ? 'Escolha sua área e sua banca, veja seu plano e faça o teste inicial para saber seu ponto de partida.'
            : 'Enquanto isso, conheça as áreas que já estão abertas para estudo.'}
        </p>
        <div className="mt-8 flex justify-center">
          <MainButton scenario={scenario} />
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="lp-footer">
      <p>© {new Date().getFullYear()} 1Conc</p>
      <p>Plataforma independente, sem vínculo com órgãos públicos ou bancas.</p>
      <Link to="/login">Entrar</Link>
    </footer>
  );
}
