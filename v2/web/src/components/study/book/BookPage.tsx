import { useState } from 'react';
import { BookA, GraduationCap, HeartHandshake, ListChecks, Pin, TriangleAlert } from 'lucide-react';
import type { Lesson, LessonTask, PageFeedback } from '../../../types/school.ts';
import { TaskOptions } from '../TaskCard.tsx';
import { Figure } from './Figure.tsx';
import { Owl } from './drawings.tsx';

const PRAISE = [
  'Muito bem! Você entendeu a ideia.',
  'Isso mesmo! Continue assim.',
  'Excelente! Mais uma página dominada.',
  'Perfeito! Seu estudo está rendendo.',
  'Mandou bem! Vamos para a próxima.',
];
const COMEBACK = 'Você conseguiu! Errar, rever e acertar é o jeito mais forte de aprender.';

interface Props {
  block: Lesson['blocks'][number];
  number: number;
  studentName: string;
  feedback: PageFeedback | null;
  busy: boolean;
  onAnswer: (questionId: string, answer: number[]) => void;
}

/** Uma página do livro: texto, figura, palavras novas e a pergunta do fim. */
export function BookPage({ block, number, studentName, feedback, busy, onAnswer }: Props) {
  const next = feedback?.reinforcement;
  return (
    <article className="space-y-6">
      <h2 className="font-editorial text-2xl leading-tight text-[var(--ink-primary)] sm:text-3xl">
        {block.title}
      </h2>
      {block.opening && (
        <p className="font-editorial text-lg leading-relaxed text-[var(--accent)] italic">
          {block.opening}
        </p>
      )}
      <Paragraphs text={block.explanation} />
      {block.figure && <Figure figure={block.figure} number={number} />}
      {block.example && <Example text={block.example} />}
      {block.detail && (
        <section className="rounded-2xl border border-[var(--border-subtle)] px-5 py-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-[var(--accent)]">
            <GraduationCap aria-hidden className="h-5 w-5" /> Para ir mais fundo
          </h3>
          <Paragraphs text={block.detail} />
        </section>
      )}
      {block.solved && <Solved solved={block.solved} />}

      {block.terms.length > 0 && (
        <section className="rounded-2xl bg-[var(--surface-subtle)] px-5 py-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
            <BookA aria-hidden className="h-4 w-4 text-[var(--accent)]" /> Palavras novas
          </h3>
          <dl className="mt-2 space-y-1.5 text-sm leading-relaxed">
            {block.terms.map((t) => (
              <div key={t.term}>
                <dt className="inline font-semibold text-[var(--ink-primary)]">{t.term}: </dt>
                <dd className="inline text-[var(--ink-secondary)]">{t.meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {block.pitfall && (
        <p className="flex gap-3 rounded-2xl bg-red-50 px-5 py-4 text-base text-red-950">
          <TriangleAlert aria-hidden className="mt-1 h-4 w-4 shrink-0" />
          <span>
            <strong>Cuidado com a pegadinha: </strong>
            {block.pitfall}
          </span>
        </p>
      )}
      {block.remember && (
        <p className="flex gap-3 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 px-5 py-4 text-base text-amber-950">
          <Pin aria-hidden className="mt-1 h-4 w-4 shrink-0" />
          <span>
            <strong>Guarde isto: </strong>
            {block.remember}
          </span>
        </p>
      )}

      <section className="space-y-5 border-t-2 border-dashed border-[var(--border-strong)] pt-6">
        <h3 className="text-base font-bold text-[var(--ink-primary)]">Agora é com você</h3>
        <Question
          key={feedback?.question.id ?? block.task.id}
          task={feedback?.question ?? block.task}
          feedback={feedback}
          busy={busy}
          onAnswer={onAnswer}
        />
        <div aria-live="polite" className="space-y-5">
          {feedback && <Reply feedback={feedback} name={studentName} number={number} />}
          {next && (
            <div className="space-y-5 rounded-3xl border-2 border-[var(--accent-border)] bg-[var(--accent-soft)] p-5">
              <h4 className="flex items-center gap-2 text-base font-bold text-[var(--accent-ink)]">
                <HeartHandshake aria-hidden className="h-5 w-5" /> Vamos ver de outro jeito
              </h4>
              <Paragraphs text={next.explanation} />
              {next.example && <Example text={next.example} />}
            </div>
          )}
        </div>
        {next && (
          <Question
            key={next.question.id}
            task={next.question}
            feedback={null}
            busy={busy}
            onAnswer={onAnswer}
          />
        )}
      </section>
    </article>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="space-y-4 text-base leading-[1.8] text-[var(--ink-primary)] sm:text-[1.0625rem]">
      {text
        .split(/\n+/)
        .filter((p) => p.trim())
        .map((p, i) => (
          <p key={i}>{p}</p>
        ))}
    </div>
  );
}

function Solved({ solved }: { solved: NonNullable<Lesson['blocks'][number]['solved']> }) {
  return (
    <section className="space-y-3 rounded-2xl bg-[var(--accent-soft)] px-5 py-4 text-base leading-relaxed text-[var(--ink-primary)]">
      <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--accent-ink)]">
        <ListChecks aria-hidden className="h-5 w-5" /> Questão resolvida
      </h3>
      <p className="font-semibold whitespace-pre-line">{solved.question}</p>
      <ol className="list-decimal space-y-1.5 pl-6">
        {solved.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>
        <strong>Conclusão: </strong>
        {solved.conclusion}
      </p>
    </section>
  );
}

function Example({ text }: { text: string }) {
  return (
    <div className="rounded-r-2xl border-l-4 border-[var(--accent)] bg-[var(--surface-card)] py-1 pl-5">
      <p className="text-sm font-bold text-[var(--accent)]">Na prática</p>
      <p className="mt-1 text-base leading-relaxed whitespace-pre-line text-[var(--ink-primary)]">
        {text}
      </p>
    </div>
  );
}

interface QuestionProps {
  task: LessonTask;
  /** Presente quando esta pergunta já foi respondida. */
  feedback: PageFeedback | null;
  busy: boolean;
  onAnswer: (questionId: string, answer: number[]) => void;
}

function Question({ task, feedback, busy, onAnswer }: QuestionProps) {
  const [value, setValue] = useState<number[]>([]);
  return (
    <div className="space-y-4">
      <p className="text-base font-semibold whitespace-pre-line text-[var(--ink-primary)]">
        {task.prompt}
      </p>
      <TaskOptions
        task={task}
        value={value}
        onChange={setValue}
        disabled={busy || feedback !== null}
        answer={feedback?.answer}
      />
      {!feedback && (
        <button
          type="button"
          disabled={busy || value.length === 0}
          onClick={() => onAnswer(task.id, value)}
          className="rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Conferindo…' : 'Responder'}
        </button>
      )}
    </div>
  );
}

function Reply({ feedback, name, number }: { feedback: PageFeedback; name: string; number: number }) {
  const { correct, done, tries, explanation } = feedback;
  const title = correct
    ? `Parabéns, ${name}!`
    : done
      ? 'Tudo bem, esse ponto é difícil mesmo.'
      : 'Quase! Sem problema, vamos juntos.';
  const text = correct
    ? tries > 1
      ? COMEBACK
      : PRAISE[(number - 1) % PRAISE.length]
    : done
      ? 'Leia a explicação com calma e siga em frente. O desafio final volta a esse assunto.'
      : null;
  return (
    <div
      className={`flex items-center gap-4 rounded-3xl px-5 py-4 ${
        correct ? 'bg-emerald-50 text-emerald-950' : 'bg-amber-50 text-amber-950'
      }`}
    >
      <Owl mood={correct ? 'comemora' : 'apoia'} className="h-20 w-20 shrink-0 sm:h-24 sm:w-24" />
      <div className="min-w-0 text-sm leading-relaxed">
        <p className="text-base font-bold">{title}</p>
        {text && <p>{text}</p>}
        {explanation && <p className="mt-1">{explanation}</p>}
      </div>
    </div>
  );
}
