import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { api, errorMessage } from '../../services/api.ts';
import type { PastExam } from '../../types/school.ts';

const BOARDS = ['CEBRASPE', 'FGV', 'FCC', 'VUNESP', 'CESGRANRIO'];
const MAX_BYTES = 5_500_000;
const REFRESH_MS = 10_000;
const card = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6';
const input =
  'mt-1 block w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-2 text-sm font-normal';
const label = 'block text-xs font-semibold text-[var(--ink-primary)]';

const STATUS: Record<PastExam['status'], string> = {
  lendo: 'Lendo o PDF…',
  revisao: 'Aguardando sua aprovação',
  publicada: 'Em uso',
  falhou: 'A leitura parou',
};

const REPORT: Record<string, string> = {
  salvas: 'lidas',
  anuladas: 'anuladas',
  semGabarito: 'sem gabarito seguro',
  comImagem: 'dependem de imagem',
  repetidas: 'repetidas',
  invalidas: 'incompletas',
  naoLidas: 'não lidas',
};

/** Rota /admin/provas-antigas: alimenta o banco com provas reais e o gabarito oficial. */
export function AdminPastExamsPage() {
  const { student } = useStudentSession();
  return student.isAdmin ? <PastExams /> : <Navigate to="/evolucao" replace />;
}

function PastExams() {
  const { data, error, reload } = useApi(api.adminPastExams);
  const reading = data?.items.some((e) => e.status === 'lendo') ?? false;

  useEffect(() => {
    if (!reading) return;
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reading, reload]);

  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-8">
      <header>
        <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">Provas antigas</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Envie a prova e o gabarito definitivo publicados pela banca. As questões aprovadas entram
          nas provas, ensinam o estilo da banca aos agentes e mostram o que tende a cair.
        </p>
      </header>

      <UploadForm onSent={() => void reload()} />

      {error && <ApiErrorNotice message={error} onRetry={() => void reload()} />}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[var(--ink-primary)]">Enviadas</h2>
        {data?.items.length === 0 && (
          <p className="text-sm text-[var(--ink-muted)]">Nenhuma prova enviada ainda.</p>
        )}
        {data?.items.map((exam) => (
          <ExamCard key={exam.id} exam={exam} onDone={() => void reload()} />
        ))}
      </section>
    </div>
  );
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Não consegui abrir o arquivo.'));
    reader.readAsDataURL(file);
  });
}

function UploadForm({ onSent }: { onSent: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const file = (name: string) => {
      const value = form.get(name);
      return value instanceof File && value.size > 0 ? value : null;
    };
    const [exam, key] = [file('examFile'), file('keyFile')];

    setError('');
    if ((!exam && !text('examUrl')) || (!key && !text('keyUrl')))
      return setError('Informe a prova e o gabarito, por arquivo ou por link.');
    if ((exam?.size ?? 0) + (key?.size ?? 0) > MAX_BYTES)
      return setError('Os dois arquivos juntos passam de 5,5 MB.');

    setBusy(true);
    try {
      await api.uploadPastExam({
        board: text('board'),
        organ: text('organ'),
        role: text('role'),
        examYear: Number(text('examYear')),
        booklet: text('booklet'),
        examUrl: text('examUrl'),
        keyUrl: text('keyUrl'),
        examPdf: exam ? await readBase64(exam) : '',
        keyPdf: key ? await readBase64(key) : '',
        rightsConfirmed: form.get('rights') === 'on',
      });
      element.reset();
      onSent();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className={`${card} space-y-4`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Banca
          <select name="board" required className={input}>
            {BOARDS.map((board) => (
              <option key={board}>{board}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Ano da prova
          <input name="examYear" type="number" min={1990} max={2099} required className={input} />
        </label>
        <label className={label}>
          Órgão
          <input name="organ" required minLength={2} placeholder="Polícia Federal" className={input} />
        </label>
        <label className={label}>
          Cargo
          <input name="role" required minLength={2} placeholder="Agente" className={input} />
        </label>
      </div>
      <label className={label}>
        Tipo ou cor do caderno, se houver
        <input name="booklet" placeholder="Tipo 1, branca" className={input} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Prova em PDF
          <input name="examFile" type="file" accept="application/pdf" className={input} />
        </label>
        <label className={label}>
          Gabarito definitivo em PDF
          <input name="keyFile" type="file" accept="application/pdf" className={input} />
        </label>
        <label className={label}>
          ou link oficial da prova
          <input name="examUrl" type="url" placeholder="https://" className={input} />
        </label>
        <label className={label}>
          ou link oficial do gabarito
          <input name="keyUrl" type="url" placeholder="https://" className={input} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm text-[var(--ink-secondary)]">
        <input name="rights" type="checkbox" required className="mt-1" />
        <span>
          Conferi que posso usar esta prova na plataforma. Não envie arquivos de sites que proíbem
          o reaproveitamento.
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? 'Enviando…' : 'Enviar prova'}
      </button>
    </form>
  );
}

function ExamCard({ exam, onDone }: { exam: PastExam; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const classified = exam.pending - exam.unclassified;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <article className={card}>
      <h3 className="text-base font-bold text-[var(--ink-primary)]">
        {exam.organ} {exam.examYear}
      </h3>
      <p className="text-xs text-[var(--ink-secondary)]">
        {exam.role} • {exam.board}
      </p>
      <p className="mt-3 text-sm font-semibold text-[var(--ink-primary)]">{STATUS[exam.status]}</p>
      {exam.status === 'lendo' && exam.totalQuestions !== null && (
        <p className="text-sm text-[var(--ink-secondary)]">
          Questão {Math.min(exam.report.next ?? 1, exam.totalQuestions)} de {exam.totalQuestions}
        </p>
      )}
      {exam.errorMessage && <p className="text-sm text-red-700">{exam.errorMessage}</p>}
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        {Object.entries(REPORT)
          .filter(([key]) => exam.report[key])
          .map(([key, text]) => `${exam.report[key]} ${text}`)
          .join(', ')}
      </p>
      {exam.approved > 0 && (
        <p className="text-sm text-[var(--ink-secondary)]">{exam.approved} aprovadas e em uso</p>
      )}
      {exam.status !== 'lendo' && exam.pending > 0 && (
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Antes de aprovar, confira algumas na{' '}
          <Link to="/admin" className="font-semibold text-[var(--accent)] underline">
            revisão de questões
          </Link>
          .
          {exam.unclassified > 0 &&
            ` ${exam.unclassified} sem disciplina precisam ser classificadas lá.`}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        {exam.status !== 'lendo' && exam.status !== 'falhou' && classified > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => api.publishPastExam(exam.id))}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            Aprovar {classified} questões
          </button>
        )}
        {exam.status === 'falhou' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => api.retryPastExam(exam.id))}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold"
          >
            Continuar a leitura
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </article>
  );
}
