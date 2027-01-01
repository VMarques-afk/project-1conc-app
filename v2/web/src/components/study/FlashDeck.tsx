import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Brain, Lightbulb, Loader2, RotateCw, Scale } from 'lucide-react';
import { api, errorMessage } from '../../services/api.ts';
import type { StudyCard, StudySubject } from '../../types/mvp.ts';
import type { SubjectColor } from './colors.ts';

const KINDS = {
  conceito: { label: 'Conceito', icon: Brain },
  regra: { label: 'Regra', icon: Scale },
  pegadinha: { label: 'Pegadinha', icon: AlertTriangle },
  macete: { label: 'Macete', icon: Lightbulb },
} as const;

const RATINGS = [
  { id: 'errei', label: 'Não lembrei', hint: 'volta em 10 min', className: 'bg-red-600' },
  { id: 'quase', label: 'Quase', hint: 'volta amanhã', className: 'bg-amber-700' },
  { id: 'sabia', label: 'Sabia', hint: 'volta mais tarde', className: 'bg-emerald-700' },
] as const;

interface Props {
  subjects: StudySubject[];
  colors: Record<string, SubjectColor>;
  subjectId: string | null;
  onSelectSubject: (id: string | null) => void;
  onRated: (card: StudyCard) => void;
}

/** Cards coloridos por disciplina: responda de cabeça, vire e diga se lembrou. */
export function FlashDeck({ subjects, colors, subjectId, onSelectSubject, onRated }: Props) {
  const [queue, setQueue] = useState<StudyCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setQueue(null);
    setFlipped(false);
    setErrorMsg('');
    try {
      const { items } = await api.studyCards(subjectId);
      if (request === requestRef.current) setQueue(items);
    } catch (error) {
      if (request === requestRef.current) setErrorMsg(errorMessage(error));
    }
  }, [subjectId]);

  useEffect(() => {
    setDone(0);
    void load();
  }, [load]);

  const card = queue?.[0];

  const rate = async (rating: (typeof RATINGS)[number]['id']) => {
    if (!card || !flipped || saving) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await api.rateStudyCard(card.id, rating);
      const rest = queue!.slice(1);
      setFlipped(false);
      setDone((n) => n + 1);
      if (rating !== 'errei') onRated(card);
      // O que não foi lembrado volta ao fim da pilha, ainda nesta sessão.
      if (rating === 'errei') setQueue([...rest, card]);
      else if (rest.length > 0) setQueue(rest);
      else void load();
    } catch (error) {
      setErrorMsg(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const rating = RATINGS[Number(event.key) - 1];
    if (rating) void rate(rating.id);
  };

  const color = card && colors[card.subjectId];
  const kind = card && KINDS[card.kind];
  const Icon = kind?.icon;
  const name = subjects.find((s) => s.id === card?.subjectId)?.name;

  return (
    <section
      id="cards"
      onKeyDown={onKeyDown}
      className="scroll-mt-20 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-[var(--ink-primary)]">Cards de memória</h2>
        <p className="text-xs text-[var(--ink-muted)]">
          {done > 0 && `${done} respondidos agora • `}
          {queue ? `${queue.length} na pilha` : ''}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Chip active={!subjectId} onClick={() => onSelectSubject(null)}>
          Todas
        </Chip>
        {subjects.map((s) => (
          <Chip
            key={s.id}
            active={s.id === subjectId}
            color={colors[s.id]}
            onClick={() => onSelectSubject(s.id)}
          >
            {s.name}
          </Chip>
        ))}
      </div>

      <div className="mt-4">
        {errorMsg && (
          <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-xs text-red-800">
            {errorMsg}{' '}
            {!queue && (
              <button type="button" onClick={() => void load()} className="font-semibold underline">
                Tentar novamente
              </button>
            )}
          </p>
        )}

        {!queue && !errorMsg && (
          <p className="flex h-64 items-center justify-center gap-2 text-sm text-[var(--ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" /> Separando seus cards…
          </p>
        )}

        {queue && !card && (
          <div className="flex h-64 flex-col items-center justify-center gap-1 rounded-3xl bg-[var(--surface-subtle)] px-6 text-center">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              Nenhum card para agora.
            </p>
            <p className="text-xs text-[var(--ink-muted)]">
              Os que você já respondeu voltam na data certa. Novos cards são criados aos poucos.
            </p>
          </div>
        )}

        {card && color && kind && Icon && (
          <>
            <button
              type="button"
              onClick={() => setFlipped((prev) => !prev)}
              aria-label={flipped ? 'Mostrar a pergunta' : 'Mostrar a resposta'}
              className="flip-scene block h-80 w-full rounded-3xl text-left"
            >
              <span key={card.id} className={`flip-card ${flipped ? 'is-flipped' : ''}`}>
                <span
                  className="flip-face flex flex-col justify-between rounded-3xl p-6"
                  style={{ background: color.fill, color: color.ink }}
                  aria-hidden={flipped}
                >
                  <span className="flex items-center justify-between gap-3 text-xs font-semibold">
                    <span>{name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <Icon className="h-4 w-4" /> {kind.label}
                    </span>
                  </span>
                  <span className="text-xl leading-snug font-bold sm:text-2xl">{card.front}</span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                    <RotateCw className="h-3.5 w-3.5" /> Responda de cabeça e clique para virar
                  </span>
                </span>

                <span
                  className="flip-face flip-back flex flex-col gap-3 overflow-y-auto rounded-3xl border-4 bg-[var(--surface-card)] p-6"
                  style={{ borderColor: color.fill }}
                  aria-hidden={!flipped}
                >
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">{card.topic}</span>
                  <span
                    className={`leading-relaxed text-[var(--ink-primary)] ${card.back.length > 320 ? 'text-sm' : 'text-base'}`}
                  >
                    {card.back}
                  </span>
                  <span className="mt-auto text-[11px] text-[var(--ink-muted)]">
                    {card.sourceReferences.length > 0
                      ? `Fonte: ${card.sourceReferences.join('; ')}`
                      : 'Sem fonte vinculada: confira na lei ou no material.'}
                    {card.origin === 'ia' && ' • Criado por IA'}
                  </span>
                </span>
              </span>
            </button>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {RATINGS.map((rating, index) => (
                <button
                  key={rating.id}
                  type="button"
                  disabled={!flipped || saving}
                  onClick={() => void rate(rating.id)}
                  className={`rounded-2xl px-2 py-2.5 text-xs font-semibold text-white transition disabled:opacity-35 ${rating.className}`}
                >
                  {rating.label}
                  <span className="block text-[10px] font-normal">
                    {rating.hint} • tecla {index + 1}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Chip(props: {
  active: boolean;
  color?: SubjectColor;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const { active, color, onClick, children } = props;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={
        active && color
          ? { background: color.fill, color: color.ink, borderColor: color.fill }
          : undefined
      }
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
        active && !color
          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
          : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
      }`}
    >
      {color && !active && (
        <span className="h-2 w-2 rounded-full" style={{ background: color.fill }} />
      )}
      {children}
    </button>
  );
}
