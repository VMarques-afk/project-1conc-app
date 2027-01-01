import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import type { StudyOverview } from '../../types/mvp.ts';
import { formatDuration } from './colors.ts';

const MINUTES = [30, 45, 60, 90, 120, 180, 240, 360];
const FIELD =
  'mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2.5 text-sm text-[var(--ink-primary)]';

/** Concurso, data da prova e tempo por dia: as três escolhas que montam o plano. */
export function StudyGoalForm(props: {
  study: Pick<StudyOverview, 'today' | 'contest' | 'contests' | 'examDate' | 'dailyMinutes'>;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const { study, onSaved, onCancel } = props;
  const { student, updateProfile } = useStudentSession();
  const [contestId, setContestId] = useState(study.contest?.id ?? '');
  const [examDate, setExamDate] = useState(study.examDate ?? '');
  const [minutes, setMinutes] = useState(study.dailyMinutes);
  const [saving, setSaving] = useState(false);

  const chosen = study.contests.find((c) => c.id === contestId);
  const mine = study.contests.filter((c) => c.area === student.area);
  const others = study.contests.filter((c) => c.area !== student.area);
  const options = MINUTES.includes(minutes) ? MINUTES : [...MINUTES, minutes].sort((a, b) => a - b);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const saved = await updateProfile({
      ...(contestId !== (study.contest?.id ?? '') && { targetContest: contestId }),
      ...(examDate !== (study.examDate ?? '') && { examDate }),
      dailyMinutes: minutes,
    });
    setSaving(false);
    if (saved) onSaved();
  };

  return (
    <form
      onSubmit={save}
      className="rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5"
    >
      <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--ink-primary)]">
        <CalendarClock className="h-5 w-5 text-[var(--accent)]" />
        Monte seu plano
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-xs font-semibold text-[var(--ink-secondary)]">
          Concurso
          <select value={contestId} onChange={(e) => setContestId(e.target.value)} className={FIELD}>
            <option value="">Só a minha área, sem concurso</option>
            {[
              { label: 'Da sua área', items: mine },
              { label: 'Outras áreas', items: others },
            ].map(
              (group) =>
                group.items.length > 0 && (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.organ} — {c.role}
                      </option>
                    ))}
                  </optgroup>
                )
            )}
          </select>
        </label>
        <label className="text-xs font-semibold text-[var(--ink-secondary)]">
          Data da prova oficial
          <input
            type="date"
            value={examDate}
            min={study.today}
            onChange={(e) => setExamDate(e.target.value)}
            className={FIELD}
          />
        </label>
        <label className="text-xs font-semibold text-[var(--ink-secondary)]">
          Tempo por dia
          <select
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className={FIELD}
          >
            {options.map((m) => (
              <option key={m} value={m}>
                {formatDuration(m * 60)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs text-[var(--ink-secondary)]">
        Confira a data no edital oficial. Se ela ainda não saiu, deixe em branco ou use uma estimativa.
        {chosen && chosen.id !== study.contest?.id && (
          <>
            {' '}
            Ao salvar, suas provas passam a seguir a banca {chosen.board}
            {chosen.area !== student.area && ' e a área do site muda para a deste concurso'}.
          </>
        )}
      </p>
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Criar meu plano'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-card)]"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
