import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, X } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { LEVELS } from '../../components/study/Levels.tsx';
import { Owl } from '../../components/study/book/drawings.tsx';
import { bookLink } from '../../components/study/lessonLink.ts';
import { api, errorMessage } from '../../services/api.ts';
import type { PlacementStep } from '../../types/school.ts';

const primary =
  'rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white disabled:opacity-50';
const secondary =
  'rounded-xl border border-[var(--border-subtle)] px-6 py-3 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50';

/** Rota /estudos/nivelamento?disciplina=…: dez perguntas que se ajustam às respostas. */
export function PlacementPage() {
  const [params] = useSearchParams();
  const subjectId = params.get('disciplina') ?? '';
  const [step, setStep] = useState<PlacementStep | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (request: () => Promise<PlacementStep>) => {
    setBusy(true);
    setError('');
    try {
      setStep(await request());
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }, []);
  const start = useCallback(() => run(() => api.startPlacement(subjectId)), [run, subjectId]);

  useEffect(() => {
    void start();
  }, [start]);

  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-5">
      <Link
        to={bookLink(subjectId)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]"
      >
        <ArrowLeft className="h-4 w-4" /> Voltar ao livro
      </Link>
      {error && <ApiErrorNotice message={error} onRetry={() => void start()} />}
      {!step && !error && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]"
        >
          <Loader2 className="h-4 w-4 animate-spin" /> Escolhendo a primeira pergunta…
        </p>
      )}
      {step?.status === 'pergunta' && (
        <Question
          key={step.question.id}
          step={step}
          busy={busy}
          onAnswer={(option) =>
            void run(() => api.answerPlacement(step.id, step.question.id, option))
          }
        />
      )}
      {step?.status === 'resultado' && <Result step={step} subjectId={subjectId} />}
    </div>
  );
}

interface QuestionProps {
  step: Extract<PlacementStep, { status: 'pergunta' }>;
  busy: boolean;
  onAnswer: (option: string | null) => void;
}

function Question({ step, busy, onAnswer }: QuestionProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Leva o leitor de tela para a pergunta nova.
  useEffect(() => title.current?.focus(), []);

  return (
    <section className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 sm:p-8">
      <header>
        <h1
          ref={title}
          tabIndex={-1}
          className="font-editorial text-2xl text-[var(--ink-primary)] outline-none"
        >
          Nivelamento: pergunta {step.number} de {step.total}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Não vale nota. Se não souber, diga “Não sei”: chutar atrapalha o professor a achar o seu nível.
        </p>
        <div aria-hidden className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
          <div
            className="h-full rounded-full bg-[var(--accent)]"
            style={{ width: `${((step.number - 1) / step.total) * 100}%` }}
          />
        </div>
      </header>
      <div>
        <p className="text-xs font-semibold text-[var(--accent)]">{step.question.topic}</p>
        <p className="mt-2 text-base leading-relaxed whitespace-pre-line text-[var(--ink-primary)]">
          {step.question.statement}
        </p>
      </div>
      <div role="group" aria-label="Alternativas" className="grid gap-2">
        {step.question.options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected === option.id}
            disabled={busy}
            onClick={() => setSelected(option.id)}
            className={`flex gap-3 rounded-xl border px-4 py-3 text-left text-sm text-[var(--ink-primary)] ${
              selected === option.id
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] hover:border-[var(--accent)]'
            }`}
          >
            <strong>{option.id}</strong>
            <span>{option.text}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || selected === null}
          onClick={() => onAnswer(selected)}
          className={primary}
        >
          {step.number === step.total ? 'Ver meu nível' : 'Próxima'}
        </button>
        <button type="button" disabled={busy} onClick={() => onAnswer(null)} className={secondary}>
          Não sei
        </button>
      </div>
    </section>
  );
}

function Result(props: { step: Extract<PlacementStep, { status: 'resultado' }>; subjectId: string }) {
  const { step, subjectId } = props;
  return (
    <div className="space-y-6">
      <section
        role="status"
        className="flex flex-col items-center gap-5 rounded-3xl bg-[var(--accent)] p-6 text-center text-white sm:flex-row sm:p-8 sm:text-left"
      >
        <span className="rounded-full bg-white/90 p-3">
          <Owl mood="comemora" className="h-24 w-24" />
        </span>
        <div>
          <p className="text-sm">Seu ponto de partida</p>
          <h1 className="font-editorial text-3xl">{step.levelName}</h1>
          <p className="mt-2 text-sm leading-relaxed">
            Você acertou {step.correct} de {step.total}. {LEVELS[step.level].text} O nível muda
            conforme você estuda e faz provas.
          </p>
        </div>
      </section>
      <Link to={bookLink(subjectId)} className={`${primary} inline-block`}>
        Escolher um capítulo
      </Link>

      <section>
        <h2 className="text-base font-semibold text-[var(--ink-primary)]">Correção</h2>
        <ol className="mt-3 space-y-3">
          {step.review.map((item, index) => {
            const text = (id: string) => item.options.find((o) => o.id === id)?.text;
            return (
              <li
                key={item.id}
                className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 text-sm leading-relaxed text-[var(--ink-primary)]"
              >
                <p
                  className={`flex items-center gap-2 font-semibold ${item.correct ? 'text-emerald-800' : 'text-red-800'}`}
                >
                  {item.correct ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                  {index + 1}. {item.correct ? 'Certa' : item.selected ? 'Errada' : 'Não sei'} •{' '}
                  {item.topic}
                </p>
                <p className="whitespace-pre-line">{item.statement}</p>
                {item.selected && !item.correct && (
                  <p>
                    <strong>Sua resposta:</strong> {text(item.selected)}
                  </p>
                )}
                <p>
                  <strong>Resposta certa:</strong> {text(item.correctOption)}
                </p>
                {item.commentary && (
                  <p className="text-[var(--ink-secondary)]">{item.commentary}</p>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
