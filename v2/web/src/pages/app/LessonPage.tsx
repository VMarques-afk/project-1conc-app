import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, GraduationCap, X } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { BookPage } from '../../components/study/book/BookPage.tsx';
import { Owl } from '../../components/study/book/drawings.tsx';
import { LevelSteps, LEVELS } from '../../components/study/Levels.tsx';
import { bookLink, lessonLink } from '../../components/study/lessonLink.ts';
import { TaskHeading, TaskOptions, initialAnswer } from '../../components/study/TaskCard.tsx';
import { useStudyTimer } from '../../components/study/useStudyTimer.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { api, errorMessage } from '../../services/api.ts';
import type { Lesson, LessonResult, Level, PageFeedback } from '../../types/school.ts';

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
  const wanted = Number(params.get('nivel')) || null;
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [preparing, setPreparing] = useState<Level | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    setLesson(null);
    setPreparing(null);
    setError('');

    // A primeira aula de um tópico é escrita na hora; as seguintes já estão prontas.
    const load = async () => {
      try {
        const reply = await api.openLesson(subjectId, topic, wanted);
        if (!active) return;
        if (reply.status === 'pronta') setLesson(reply.lesson);
        else {
          setPreparing(reply.level);
          timer = window.setTimeout(() => void load(), POLL_MS);
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    };
    void load();

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [subjectId, topic, wanted, round]);

  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-5">
      <nav className="flex flex-wrap justify-between gap-3 text-sm font-semibold text-[var(--accent)]">
        <Link to={bookLink(subjectId)} className="inline-flex items-center gap-1.5">
          <ArrowLeft className="h-4 w-4" /> Capítulos do livro
        </Link>
        <Link to="/estudos/trilha">Minha trilha</Link>
      </nav>
      {error && <ApiErrorNotice message={error} onRetry={() => setRound((n) => n + 1)} />}
      {!error && !lesson && (
        <div role="status" className="py-20 text-center">
          <Owl mood="ensina" className="mx-auto h-32 w-32 motion-safe:animate-pulse" />
          <p className="mt-4 text-base font-semibold text-[var(--ink-primary)]">
            {preparing
              ? `O professor está escrevendo o capítulo: ${LEVELS[preparing].name}`
              : 'Abrindo o capítulo'}
          </p>
          {preparing && (
            <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
              Ele planeja as páginas, escreve e confere tudo. Costuma levar de dois a cinco minutos, e
              você pode estudar outra coisa enquanto isso. Depois, o capítulo abre na hora.
            </p>
          )}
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
  const { student } = useStudentSession();
  const [feedback, setFeedback] = useState<Array<PageFeedback | null>>(() =>
    lesson.blocks.map((b) => b.feedback)
  );
  // Volta à primeira página sem terminar; capa (-1) para quem ainda não começou.
  const firstOpen = lesson.blocks.findIndex((b) => !b.feedback?.done);
  const started = lesson.blocks.some((b) => b.feedback);
  const [step, setStep] = useState(
    finishedBefore || firstOpen === -1 ? lesson.blocks.length : started ? firstOpen : -1
  );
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
    setError('');
    top.current?.scrollIntoView({ behavior: 'smooth' });
  };

  if (step >= lesson.blocks.length)
    return (
      <div ref={top} className="scroll-mt-24">
        <Challenge lesson={lesson} onStudy={(page) => go(page ? page - 1 : -1)} onRetry={onReload} />
      </div>
    );

  if (step < 0)
    return (
      <div ref={top} className="scroll-mt-24">
        <Cover lesson={lesson} onOpen={() => go(0)} onSkip={() => go(lesson.blocks.length)} />
      </div>
    );

  const answer = async (questionId: string, value: number[]) => {
    setBusy(true);
    setError('');
    try {
      const reply = await api.answerLessonTask(lesson.id, questionId, value);
      setFeedback((prev) => prev.map((f, i) => (i === step ? reply : f)));
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };
  const last = step === lesson.blocks.length - 1;
  const done = feedback[step]?.done ?? false;

  return (
    <div ref={top} className="scroll-mt-24 space-y-5">
      <div className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-lg shadow-black/5">
        <header className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--accent)] px-5 py-3 text-xs font-semibold text-white sm:px-10">
          <h1 className="min-w-0">
            {lesson.title} <span className="font-normal">• {lesson.levelName}</span>
          </h1>
          <span className="shrink-0">
            Página {step + 1} de {lesson.blocks.length}
          </span>
        </header>
        <div className="px-5 py-8 sm:px-10">
          <BookPage
            key={step}
            block={lesson.blocks[step]}
            number={step + 1}
            studentName={student.name.split(' ')[0]}
            feedback={feedback[step]}
            busy={busy}
            onAnswer={(id, value) => void answer(id, value)}
          />
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => go(step - 1)} className={secondary}>
          {step === 0 ? 'Capa' : 'Página anterior'}
        </button>
        <button type="button" disabled={!done} onClick={() => go(step + 1)} className={primary}>
          {last ? 'Ir para o desafio' : 'Virar a página'}
        </button>
      </div>
      {!done && (
        <p className="text-right text-xs text-[var(--ink-secondary)]">
          Responda à pergunta do fim da página para continuar.
        </p>
      )}
      <Sources lesson={lesson} />
    </div>
  );
}

interface CoverProps {
  lesson: Lesson;
  onOpen: () => void;
  onSkip: () => void;
}

/** Capa do capítulo: o que o aluno vai aprender e como o livro funciona. */
function Cover({ lesson, onOpen, onSkip }: CoverProps) {
  return (
    <div className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-lg shadow-black/5">
      <div className="flex flex-col items-center gap-5 bg-[var(--accent)] px-6 py-8 text-center text-white sm:flex-row sm:px-10 sm:text-left">
        <span className="rounded-full bg-white/90 p-3">
          <Owl mood="ensina" className="h-28 w-28" />
        </span>
        <div className="min-w-0">
          <p className="text-sm">
            {lesson.topic} • Nível {lesson.level}: {lesson.levelName}
          </p>
          <h1 className="font-editorial mt-1 text-3xl leading-tight">{lesson.title}</h1>
          <p className="mt-3 text-sm">
            {lesson.blocks.length} páginas • cerca de {lesson.minutes} minutos
          </p>
        </div>
      </div>
      <div className="space-y-6 px-6 py-8 sm:px-10">
        <LevelSteps lesson={lesson} />
        <p className="flex gap-3 rounded-2xl bg-[var(--accent-soft)] px-5 py-4 text-sm leading-relaxed text-[var(--ink-primary)]">
          <GraduationCap aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
          <span>
            <strong>
              Seu nível nesta matéria: {lesson.professor.name}
              {!lesson.professor.measured && ' (ainda não medido)'}.
            </strong>{' '}
            {lesson.professor.reason}
          </span>
        </p>
        <p className="text-base leading-relaxed text-[var(--ink-primary)]">{lesson.goal}</p>
        <section>
          <h2 className="text-base font-bold text-[var(--ink-primary)]">Neste capítulo</h2>
          <ol className="mt-3 space-y-2">
            {lesson.blocks.map((b, i) => (
              <li key={`${i}-${b.title}`} className="flex gap-3 text-base text-[var(--ink-primary)]">
                <span className="w-6 shrink-0 text-right font-bold text-[var(--accent)]">
                  {i + 1}
                </span>
                {b.title}
              </li>
            ))}
          </ol>
        </section>
        <p className="rounded-2xl bg-[var(--surface-subtle)] px-5 py-4 text-sm leading-relaxed text-[var(--ink-secondary)]">
          <strong className="text-[var(--ink-primary)]">Como funciona:</strong> leia a página, veja a
          figura e responda à pergunta do fim. Se errar, eu explico de outro jeito e faço uma nova
          pergunta. No final, um desafio junta tudo.
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={onOpen} className={`${primary} inline-flex items-center gap-2`}>
            Abrir o livro <ArrowRight className="h-4 w-4" />
          </button>
          {lesson.status === 'em_andamento' && (
            <button type="button" onClick={onSkip} className={secondary}>
              Já sei este assunto
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Challenge(props: { lesson: Lesson; onStudy: (page?: number) => void; onRetry: () => void }) {
  const { lesson, onStudy, onRetry } = props;
  const [answers, setAnswers] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(lesson.challenge.map((t) => [t.id, initialAnswer(t)]))
  );
  const [result, setResult] = useState<LessonResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const top = useRef<HTMLDivElement>(null);
  // Primeira página ligada ao que o aluno errou.
  const reread = result?.advice.pages[0];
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
        <p className="text-xs font-semibold text-[var(--accent)]">
          {lesson.title} • {lesson.levelName}
        </p>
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
            <button type="button" onClick={() => onStudy()} className={secondary}>
              Ver a aula
            </button>
          </>
        )}
        {result?.passed && (
          <>
            {result.advice.action === 'avancar' && (
              <Link to={lessonLink(lesson, result.advice.level)} className={primary}>
                Subir para {LEVELS[result.advice.level].name}
              </Link>
            )}
            <Link
              to={bookLink(lesson.subjectId)}
              className={result.advice.action === 'avancar' ? secondary : primary}
            >
              Escolher outro capítulo
            </Link>
            <Link to="/estudos/trilha" className={secondary}>
              Seguir na trilha
            </Link>
          </>
        )}
        {result && !result.passed && (
          <>
            {result.advice.action === 'voltar' && (
              <Link to={lessonLink(lesson, result.advice.level)} className={primary}>
                Reforçar {LEVELS[result.advice.level].name}
              </Link>
            )}
            <button
              type="button"
              onClick={() => onStudy(reread)}
              className={result.advice.action === 'voltar' ? secondary : primary}
            >
              {result.mode === 'ja_sei'
                ? 'Fazer a aula'
                : reread
                  ? `Reler a página ${reread}`
                  : 'Rever a aula'}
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
    message = `${result.mode === 'ja_sei' ? 'Você já dominava o assunto e pulou a aula.' : 'Nível vencido.'} A revisão fica marcada para ${review}.`;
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
      <Owl mood={result.passed ? 'comemora' : 'apoia'} className="mb-2 h-24 w-24" />
      <p className="text-lg font-bold">Você acertou {percent}%</p>
      <p className="mt-1">{message}</p>
      <p className="mt-2">
        <strong>O professor recomenda: </strong>
        {result.advice.text}
      </p>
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
      Capítulo escrito por IA e conferido por um segundo modelo.
      {lesson.sources.length > 0 && ` Fontes: ${lesson.sources.join('; ')}.`} Em caso de dúvida,
      confira na norma oficial.
    </p>
  );
}
