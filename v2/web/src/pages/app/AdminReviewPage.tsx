import { useCallback, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { api, errorMessage } from '../../services/api.ts';
import type { AdminQuestion, ContentReview, StudyArea } from '../../types/mvp.ts';

const FIELDS: Record<ContentReview['kind'], Array<[key: string, label: string]>> = {
  lei: [
    ['subject', 'Disciplina'],
    ['topic', 'Tópico'],
    ['summary', 'Resumo da mudança'],
    ['previousRule', 'Regra anterior'],
    ['newRule', 'Nova regra'],
    ['content', 'Texto para o acervo'],
  ],
  material: [
    ['subject', 'Disciplina'],
    ['topic', 'Tópico'],
    ['sourceReference', 'Fonte'],
    ['content', 'Texto para o acervo'],
  ],
  edital: [
    ['organ', 'Órgão'],
    ['board', 'Banca'],
    ['status', 'Situação (aberto, previsto ou historico)'],
    ['track', 'Trilha'],
    ['requirements', 'Requisitos'],
  ],
};

interface EditalSubject {
  name: string;
  weightPercent?: number;
  syllabusTopics?: string[];
}

function subjectsToText(value: unknown): string {
  if (!Array.isArray(value)) return '';
  return (value as Array<string | EditalSubject>)
    .map((item) =>
      typeof item === 'string'
        ? item
        : [item.name, item.weightPercent ?? '', (item.syllabusTopics ?? []).join('; ')].join(' | ')
    )
    .join('\n');
}

function textToSubjects(text: string): EditalSubject[] {
  return text
    .split('\n')
    .map((line) => line.split('|').map((part) => part.trim()))
    .filter(([name]) => name)
    .map(([name, weight, topics]) => {
      const percent = Number((weight ?? '').replace('%', '').replace(',', '.'));
      return {
        name,
        ...(percent > 0 ? { weightPercent: percent } : {}),
        ...(topics ? { syllabusTopics: topics.split(';').map((t) => t.trim()).filter(Boolean) } : {}),
      };
    });
}

const cardClass = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6';

function Actions(props: { onApprove: () => Promise<unknown>; onReject: () => Promise<unknown>; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      props.onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(props.onApprove)}
        className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
      >
        Aprovar e publicar
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(props.onReject)}
        className="rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 disabled:opacity-50"
      >
        Rejeitar
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      )}
    </div>
  );
}

function ReviewCard({ review, onDone }: { review: ContentReview; onDone: () => void }) {
  const [payload, setPayload] = useState(review.payload);
  const [subjects, setSubjects] = useState(() => subjectsToText(review.payload.subjects));
  const [superseded, setSuperseded] = useState<string[]>([]);
  const isEdital = review.kind === 'edital';

  return (
    <article className={cardClass}>
      <h3 className="text-sm font-semibold text-[var(--ink-primary)]">{review.title}</h3>
      {review.sourceUrl && (
        <a
          href={review.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-semibold text-[var(--accent)] underline"
        >
          Conferir na fonte oficial
        </a>
      )}
      {typeof payload.ementa === 'string' && (
        <p className="mt-2 text-xs text-[var(--ink-secondary)]">Ementa oficial: {payload.ementa}</p>
      )}

      <div className="mt-4 grid gap-3">
        {FIELDS[review.kind].map(([key, label]) => (
          <label key={key} className="text-xs font-semibold text-[var(--ink-primary)]">
            {label}
            <textarea
              rows={key === 'content' ? 5 : 2}
              value={String(payload[key] ?? '')}
              onChange={(e) => setPayload({ ...payload, [key]: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-2 text-sm font-normal"
            />
          </label>
        ))}
      </div>

      {isEdital && (
        <label className="mt-3 block text-xs font-semibold text-[var(--ink-primary)]">
          Disciplinas do edital, uma por linha: nome | peso em % | tópicos separados por ;
          <textarea
            rows={5}
            value={subjects}
            onChange={(e) => setSubjects(e.target.value)}
            placeholder="Direito Penal | 20 | Teoria do Crime; Crimes contra a Administração"
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-2 text-sm font-normal"
          />
          <span className="mt-1 block font-normal text-[var(--ink-secondary)]">
            Ao aprovar, o concurso ganha um agente exclusivo que segue estas disciplinas. Sem elas,
            ele fica sem agente e sem prova.
          </span>
        </label>
      )}

      {review.supersededCandidates.length > 0 && (
        <fieldset className="mt-4 space-y-2">
          <legend className="text-xs font-semibold text-[var(--ink-primary)]">
            Marque só os trechos que esta norma substitui. Eles sairão do acervo.
          </legend>
          {review.supersededCandidates.map((item) => (
            <label key={item.id} className="flex items-start gap-2 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={superseded.includes(item.id)}
                onChange={(e) =>
                  setSuperseded((prev) =>
                    e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                  )
                }
              />
              <span>
                <strong>{item.sourceReference}</strong>: {item.content}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <Actions
        onApprove={() => 
          api.approveReview(
            review.id,
            isEdital ? { ...payload, subjects: textToSubjects(subjects) } : payload,
            superseded
          )
        }
        onReject={() => api.rejectReview(review.id)}
        onDone={onDone}
      />
    </article>
  );
}

function QuestionCard(props: {
  question: AdminQuestion;
  subjects: Array<{ id: string; name: string; area: StudyArea | 'concursos' }>;
  onDone: () => void;
}) {
  const { question, subjects, onDone } = props;
  const [subjectId, setSubjectId] = useState(question.subjectId ?? '');

  return (
    <article className={cardClass}>
      <p className="text-xs text-[var(--ink-muted)]">
        {question.origin === 'ia' ? 'Elaborada por IA' : `${question.organ} ${question.examYear}`} •{' '}
        {question.board} • {question.subjectTag} • {question.topicTag}
      </p>
      <p className="mt-2 whitespace-pre-line text-sm text-[var(--ink-primary)]">{question.statement}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {question.options.map((option) => (
          <li
            key={option.id}
            className={
              question.correctOptionIds.includes(option.id)
                ? 'font-semibold text-emerald-700'
                : 'text-[var(--ink-secondary)]'
            }
          >
            {option.id}) {option.text}
          </li>
        ))}
      </ul>
      {question.officialCommentary && (
        <p className="mt-3 text-xs text-[var(--ink-secondary)]">{question.officialCommentary}</p>
      )}
      <label className="mt-4 block text-xs font-semibold text-[var(--ink-primary)]">
        Disciplina em que a questão será usada
        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="mt-1 block w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-2 text-sm font-normal"
        >
          <option value="">Escolha antes de aprovar</option>
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.area === 'concursos' ? 'Concursos' : AREA_CATALOG[subject.area].shortName}: {subject.name}
            </option>
          ))}
        </select>
      </label>
      <Actions
        onApprove={() => api.approveQuestion(question.id, subjectId)}
        onReject={() => api.rejectQuestion(question.id)}
        onDone={onDone}
      />
    </article>
  );
}

/**
 * Rota /admin — nada que a IA escreve sobre leis e editais é publicado sem passar aqui.
 * Esconder a tela é só conveniência; quem protege os dados é a API.
 */
export function AdminReviewPage() {
  const { student } = useStudentSession();
  return student.isAdmin ? <ReviewQueue /> : <Navigate to="/evolucao" replace />;
}

function ReviewQueue() {
  const [status, setStatus] = useState<'pendente' | 'verificada_auto'>('pendente');
  const loadQuestions = useCallback(() => api.adminQuestions(status), [status]);
  const reviews = useApi(api.adminReviews);
  const questions = useApi(loadQuestions);

  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-8">
      <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">Revisão de conteúdo</h1>

      <section className="space-y-4">
        <h2 className="text-lg font-bold">Leis, editais e materiais</h2>
        {reviews.error && <ApiErrorNotice message={reviews.error} onRetry={() => void reviews.reload()} />}
        {reviews.data?.items.length === 0 && (
          <p className="text-sm text-[var(--ink-muted)]">Nada aguardando revisão.</p>
        )}
        {reviews.data?.items.map((review) => (
          <ReviewCard key={review.id} review={review} onDone={() => void reviews.reload()} />
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Questões</h2>
          <select
            aria-label="Situação das questões"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-xs"
          >
            <option value="pendente">Pendentes (fora das provas)</option>
            <option value="verificada_auto">Em uso, sem revisão humana</option>
          </select>
        </div>
        {questions.error && (
          <ApiErrorNotice message={questions.error} onRetry={() => void questions.reload()} />
        )}
        {questions.data?.items.length === 0 && (
          <p className="text-sm text-[var(--ink-muted)]">Nenhuma questão nesta situação.</p>
        )}
        {questions.data?.items.map((question) => (
          <QuestionCard
            key={question.id}
            question={question}
            subjects={questions.data?.subjects ?? []}
            onDone={() => void questions.reload()} />
        ))}
      </section>
    </div>
  );
}
