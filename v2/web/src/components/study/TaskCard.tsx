import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Lightbulb, X } from 'lucide-react';
import type { LessonTask, TaskFeedback } from '../../types/school.ts';

/** Ordem inicial da tarefa "ordenar": como o servidor enviou. */
export function initialAnswer(task: LessonTask): number[] {
  return task.type === 'ordenar' ? task.options.map((_, i) => i + 1) : [];
}

interface OptionsProps {
  task: LessonTask;
  value: number[];
  onChange: (value: number[]) => void;
  disabled: boolean;
  /** Gabarito, quando a tarefa já terminou. */
  answer?: number[] | null;
}

/** Alternativas de uma tarefa. Os números começam em 1, como na API. */
export function TaskOptions({ task, value, onChange, disabled, answer }: OptionsProps) {
  if (task.type === 'ordenar') {
    const shown = answer ?? value;
    const move = (index: number, step: number) => {
      const next = [...value];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      onChange(next);
    };
    return (
      <ol className="space-y-2">
        {shown.map((option, index) => (
          <li
            key={option}
            className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-2 text-sm"
          >
            <span className="font-bold text-[var(--accent)]">{index + 1}</span>
            <span className="flex-1">{task.options[option - 1]}</span>
            {!disabled && (
              <span className="flex gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  aria-label={`Subir: ${task.options[option - 1]}`}
                  className="rounded-lg border border-[var(--border-subtle)] p-2 disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={index === shown.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label={`Descer: ${task.options[option - 1]}`}
                  className="rounded-lg border border-[var(--border-subtle)] p-2 disabled:opacity-30"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div role="group" aria-label="Alternativas" className="grid gap-2">
      {task.options.map((option, index) => {
        const number = index + 1;
        const selected = value.includes(number);
        const right = answer?.includes(number);
        return (
          <button
            key={option}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange([number])}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
              right
                ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-900'
                : selected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink-primary)] enabled:hover:border-[var(--accent)]'
            }`}
          >
            <span>{option}</span>
            {right && <Check aria-label="Resposta certa" className="h-4 w-4 shrink-0" />}
            {answer && selected && !right && (
              <X aria-label="Sua resposta" className="h-4 w-4 shrink-0" />
            )}
          </button>
        );
      })}
    </div>
  );
}

const TYPE_LABEL: Record<LessonTask['type'], string> = {
  escolha: 'Escolha a resposta certa',
  julgar: 'Certo ou errado?',
  completar: 'Complete a frase',
  ordenar: 'Coloque na ordem certa',
};

export function TaskHeading({ task }: { task: LessonTask }) {
  return (
    <div>
      <p className="text-xs font-semibold text-[var(--accent)]">{TYPE_LABEL[task.type]}</p>
      <p className="mt-1 text-sm font-semibold whitespace-pre-line text-[var(--ink-primary)]">
        {task.prompt}
      </p>
    </div>
  );
}

interface MiniTaskProps {
  task: LessonTask;
  feedback: TaskFeedback | null;
  busy: boolean;
  onAnswer: (answer: number[]) => void;
}

/** Mini tarefa dentro da aula: corrigida na hora, com dica no primeiro erro. */
export function MiniTask({ task, feedback, busy, onAnswer }: MiniTaskProps) {
  const [value, setValue] = useState(() => initialAnswer(task));
  const done = feedback?.done ?? false;

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-card)] p-5">
      <TaskHeading task={task} />
      <TaskOptions
        task={task}
        value={value}
        onChange={setValue}
        disabled={done || busy}
        answer={feedback?.answer}
      />
      <div aria-live="polite">
        {feedback && !done && (
          <p className="flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Ainda não. {feedback.hint} Tente mais uma vez.</span>
          </p>
        )}
        {done && feedback && (
          <p
            className={`rounded-xl px-4 py-3 text-sm ${
              feedback.correct ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-900'
            }`}
          >
            <strong>{feedback.correct ? 'Isso mesmo! ' : 'Não foi dessa vez. '}</strong>
            {feedback.explanation}
          </p>
        )}
      </div>
      {!done && (
        <button
          type="button"
          disabled={busy || value.length === 0}
          onClick={() => onAnswer(value)}
          className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          Conferir
        </button>
      )}
    </div>
  );
}
