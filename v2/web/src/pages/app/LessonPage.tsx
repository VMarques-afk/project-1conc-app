import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, X } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import {
  MiniTask,
  TaskHeading,
  TaskOptions,
  initialAnswer,
} from '../../components/study/TaskCard.tsx';
import { useStudyTimer } from '../../components/study/useStudyTimer.ts';
import { api, errorMessage } from '../../services/api.ts';
import type { Lesson, LessonResult, TaskFeedback } from '../../types/school.ts';

const POLL_MS = 4000;
const primary =
  'rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const secondary =
  'rounded-xl border border-[var(--border-subtle)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]';

/** Rota /estudos/aula?disciplina=…&topico=… */
export function LessonPage() {
  const [params] = useSearchParams();
  const subjectId = params.get('disciplina') ?? '';
  const topic = params.get('topico') ?? '';
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    setLesson(null);
    setError('');

    // A primeira aula de um tópico é escrita na hora; as seguintes já estão prontas.
    const load = async () => {
      try {
        const reply = await api.openLesson(subjectId, topic);
        if (!active) return;
        if (reply.status === 'pronta') setLesson(reply.lesson);
        else timer = window.setTimeout(() => void load(), POLL_MS);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    };
    void load();

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [subjectId, topic, round]);

  return (
    <div className="animate-fade-slide mx-auto max-w-2xl space-y-6">
      <Link
        to="/estudos/trilha"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]"
      >
        <ArrowLeft className="h-4 w-4" /> Minha trilha
      </Link>
      {error && <ApiErrorNotice message={error} onRetry={() => setRound((n) => n + 1)} />}
      {!error && !lesson && (
        <div role="status" className="py-20 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-[var(--accent)]" />
          <p className="mt-4 text-sm font-semibold text-[var(--ink-primary)]">Preparando sua aula</p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Ela é escrita e conferida agora. Costuma levar de um a dois minutos.
          </p>
        </div>
      )}
      {lesson && (
        <LessonView
          key={`${lesson.id}-${round}`}
          lesson={lesson}
          onReload={() => setRound((n) => n + 1)}
        />
      )}
    </div>
  );
}

function LessonView({ lesson, onReload }: { lesson: Lesson; onReload: () => void }) {
  const finishedBefore = lesson.status !== 'em_andamento';
  const [feedback, setFeedback] = useState<Record<number, TaskFeedback | null>>(() =>
    Object.fromEntries(lesson.blocks.map((b, i) => [i, b.feedback]))
  );
  // Volta ao primeiro bloco cuja tarefa ainda não foi feita.
  const firstOpen = lesson.blocks.findIndex((b) => b.task && !b.feedback?.done);
  const [step, setStep] = useState(firstOpen === -1 ? lesson.blocks.length : firstOpen);
  const [challenge, setChallenge] = useState(finishedBefore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const top = useRef<HTMLDivElement>(null);

  // O tempo de aula conta sozinho no plano de estudos.
  const { toggle } = useStudyTimer(useCallback(() => undefined, []));
  useEffect(() => {
    toggle(lesson.subjectId);
    return () => toggle(lesson.subjectId);
  }, [toggle, lesson.subjectId]);

  const go = (target: number) => {
    setStep(target);
    setChallenge(target >= lesson.blocks.length);
    top.current?.scrollIntoView({ behavior: 'smooth' });
  };

  if (challenge || step >= lesson.blocks.length)
    return (
      <div ref={top} className="scroll-mt-24">
        <Challenge lesson={lesson} onStudy={() => go(0)} onRetry={onReload} />
      </div>
    );

  const block = lesson.blocks[step];
  const state = feedback[step];

  const answer = async (value: number[]) => {
    if (!block.task) return;
    setBusy(true);
    setError('');
    try {
      const reply = await api.answerLessonTask(lesson.id, block.task.id, value);
      setFeedback((prev) => ({ ...prev, [step]: reply }));
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      <header>
        <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">{lesson.title}</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">{lesson.goal}</p>
        <div className="mt-4 flex gap-1.5" aria-hidden>
          {lesson.blocks.map((b, i) => (
            <span
              key={`${i}-${b.title}`}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-[var(--accent)]' : 'bg-[var(--border-subtle)]'}`}
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--ink-secondary)]">
          Passo {step + 1} de {lesson.blocks.length}
        </p>
      </header>

      {step === 0 && !state && (
        <button type="button" onClick={() => setChallenge(true)} className={secondary}>
          Já sei este assunto: ir direto ao desafio
        </button>
      )}

      <article>
        <h2 className="text-lg font-bold text-[var(--ink-primary)]">{block.title}</h2>
        <p className="mt-2 text-base leading-relaxed whitespace-pre-line text-[var(--ink-primary)]">
          {block.explanation}
        </p>
        {block.example && (
          <div className="mt-4 rounded-2xl bg-[var(--surface-subtle)] px-5 py-4">
            <p className="text-xs font-semibold text-[var(--ink-secondary)]">Exemplo</p>
            <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-[var(--ink-primary)]">
              {block.example}
            </p>
          </div>
        )}
      </article>

      {block.task && (
        <MiniTask
          key={block.task.id}
          task={block.task}
          feedback={state}
          busy={busy}
          onAnswer={(value) => void answer(value)}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex justify-between gap-3">
        <button
          type="button"
          onClick={() => go(step - 1)}
          className={`${secondary} ${step === 0 ? 'invisible' : ''}`}
        >
          Voltar
        </button>
        <button
          type="button"
          disabled={block.task !== null && !state?.done}
          onClick={() => go(step + 1)}
          className={primary}
        >
          {step === lesson.blocks.length - 1 ? 'Ir para o desafio' : 'Próximo passo'}
        </button>
      </div>

      <Sources lesson={lesson} />
    </div>
  );
}

function Challenge(props: { lesson: Lesson; onStudy: () => void; onRetry: () => void }) {
  const { lesson, onStudy, onRetry } = props;
  const [answers, setAnswers] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(lesson.challenge.map((t) => [t.id, initialAnswer(t)]))
  );
  const [result, setResult] = useState<LessonResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const complete = lesson.challenge.every((t) => answers[t.id].length > 0);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(await api.finishLesson(lesson.id, answers));
      top.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      <header>
        <p className="text-xs font-semibold text-[var(--accent)]">{lesson.title}</p>
        <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">Desafio final</h1>
        {!result && (
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Responda tudo e entregue. A correção vem no fim.
          </p>
        )}
      </header>

      <div aria-live="polite">{result && <Outcome result={result} />}</div>

      {lesson.challenge.map((task) => {
        const outcome = result?.tasks.find((t) => t.id === task.id);
        return (
          <section
            key={task.id}
            className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5"
          >
            <TaskHeading task={task} />
            <TaskOptions
              task={task}
              value={answers[task.id]}
              onChange={(value) => setAnswers((prev) => ({ ...prev, [task.id]: value }))}
              disabled={busy || result !== null}
              answer={outcome?.answer}
            />
            {outcome && outcome.correct !== null && (
              <p
                className={`flex gap-2 text-sm ${outcome.correct ? 'text-emerald-800' : 'text-red-800'}`}
              >
                {outcome.correct ? (
                  <Check className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <X className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>
                  {outcome.correct ? 'Certo.' : 'Errado.'} {outcome.explanation}
                </span>
              </p>
            )}
          </section>
        );
      })}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        {!result && (
          <>
            <button
              type="button"
              disabled={busy || !complete}
              onClick={() => void submit()}
              className={primary}
            >
              {busy ? 'Corrigindo…' : 'Entregar desafio'}
            </button>
            <button type="button" onClick={onStudy} className={secondary}>
              Ver a aula
            </button>
          </>
        )}
        {result?.passed && (
          <Link to="/estudos/trilha" className={primary}>
            Seguir na trilha
          </Link>
        )}
        {result && !result.passed && (
          <>
            <button type="button" onClick={onStudy} className={primary}>
              {result.mode === 'ja_sei' ? 'Fazer a aula' : 'Rever a aula'}
            </button>
            {result.mode !== 'ja_sei' && (
              <button type="button" onClick={onRetry} className={secondary}>
                Tentar o desafio de novo
              </button>
            )}
          </>
        )}
      </div>
      <Sources lesson={lesson} />
    </div>
  );
}

function Outcome({ result }: { result: LessonResult }) {
  const percent = Math.round(result.score * 100);
  const review =
    result.reviewAt && new Date(result.reviewAt).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });

  let message = `Para concluir é preciso acertar 70%. Reveja os pontos marcados e tente de novo.`;
  if (result.passed)
    message = `${result.mode === 'ja_sei' ? 'Você já dominava o assunto e pulou a aula.' : 'Tópico dominado.'} A revisão fica marcada para ${review}.`;
  else if (result.mode === 'ja_sei')
    message = 'Para pular a aula é preciso acertar 80%. Vale a pena fazer o passo a passo.';
  else if (result.mode === 'revisao')
    message = `Você esqueceu uma parte, e isso é normal. Reveja a aula; o desafio volta em ${review}.`;

  return (
    <div
      className={`rounded-2xl px-5 py-4 text-sm ${
        result.passed ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
      }`}
    >
      <p className="text-lg font-bold">Você acertou {percent}%</p>
      <p className="mt-1">{message}</p>
      {result.summary.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5">
          {result.summary.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Sources({ lesson }: { lesson: Lesson }) {
  return (
    <p className="border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--ink-muted)]">
      Aula escrita por IA e conferida por um segundo modelo.
      {lesson.sources.length > 0 && ` Fontes: ${lesson.sources.join('; ')}.`} Em caso de dúvida,
      confira na norma oficial.
    </p>
  );
}
