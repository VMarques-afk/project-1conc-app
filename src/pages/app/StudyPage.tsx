import { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Loader2, RotateCw, Sparkles } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import {
  computeStudyPhase,
  fetchFlashcards,
  fetchStudyPrefsFromCloud,
  generateFlashcardsWithAi,
  rateFlashcard,
  saveStudyPrefsToCloud,
  type StudyFlashcard,
} from '../../services/studyPlanService.ts';

export function StudyPage() {
  const { student } = useStudentSession();
  const areaMeta = AREA_CATALOG[student.area];

  const [examDate, setExamDate] = useState<string>('');
  const [dailyMinutes, setDailyMinutes] = useState<number>(60);
  const [cards, setCards] = useState<StudyFlashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    void Promise.all([fetchStudyPrefsFromCloud(), fetchFlashcards()])
      .then(([prefs, list]) => {
        setExamDate(prefs.examDate ?? '');
        setDailyMinutes(prefs.dailyMinutes);
        setCards(list);
      })
      .finally(() => setLoading(false));
  }, [student.userId]);

  const phaseInfo = useMemo(
    () => computeStudyPhase(examDate || null),
    [examDate]
  );

  const dueCards = useMemo(() => {
    const now = Date.now();
    return cards.filter((c) => Date.parse(c.nextReviewAt) <= now);
  }, [cards]);

  const activeCard = dueCards[0] ?? null;

  const weakPlanSubjects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const res of Object.values(student.examResults)) {
      for (const diag of res.wrongDiagnoses) {
        counts.set(diag.subject, (counts.get(diag.subject) ?? 0) + 1);
      }
    }
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (entries.length > 0) {
      const totalErrors = entries.reduce((sum, [, c]) => sum + c, 0);
      return entries.slice(0, 5).map(([subject, misses]) => ({
        subject,
        minutes: Math.max(10, Math.round((misses / totalErrors) * dailyMinutes)),
        reason: `${misses} erro(s) recente(s)`,
      }));
    }

    const chosen =
      student.selectedSubjects.length > 0
        ? student.selectedSubjects.slice(0, 4)
        : ['Língua Portuguesa', 'Conhecimentos Específicos', 'Revisão Ativa'];
    const perSubject = Math.max(10, Math.round(dailyMinutes / chosen.length));
    return chosen.map((subject) => ({
      subject,
      minutes: perSubject,
      reason: 'Base do seu plano',
    }));
  }, [dailyMinutes, student.examResults, student.selectedSubjects]);

  const handleSavePrefs = async () => {
    await saveStudyPrefsToCloud(examDate || null, dailyMinutes);
    setSavedMsg('Plano atualizado.');
    window.setTimeout(() => setSavedMsg(''), 2200);
  };

  const handleGenerateCards = async () => {
    setGenerating(true);
    setErrorMsg('');
    try {
      const created = await generateFlashcardsWithAi(student, 5);
      setCards((prev) => [...created, ...prev]);
      setFlipped(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível gerar os cards agora.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleRate = async (rating: 'again' | 'good' | 'easy') => {
    if (!activeCard) return;
    const updated = await rateFlashcard(activeCard, rating, phaseInfo.intervalScale);
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setFlipped(false);
  };

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Estudos • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Plano Diário & Revisão Espaçada
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Seu ritmo e o intervalo dos cards se ajustam automaticamente conforme a data da prova.
          </p>
        </div>

        <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-ink)]">
          Fase: {phaseInfo.label}
          {phaseInfo.daysLeft !== null ? ` • ${phaseInfo.daysLeft} dias restantes` : ''}
        </span>
      </div>

      {/* Configuração de Data da Prova & Tempo Diário */}
      <section className="grid gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 md:grid-cols-12 md:items-end">
        <div className="space-y-1.5 md:col-span-4">
          <label
            htmlFor="exam-date"
            className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]"
          >
            <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
            Data prevista da prova
          </label>
          <input
            id="exam-date"
            type="date"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="space-y-1.5 md:col-span-4">
          <label
            htmlFor="daily-minutes"
            className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]"
          >
            <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
            Tempo por dia ({dailyMinutes} min)
          </label>
          <input
            id="daily-minutes"
            type="range"
            min={20}
            max={240}
            step={10}
            value={dailyMinutes}
            onChange={(e) => setDailyMinutes(Number(e.target.value))}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="flex items-center gap-2 md:col-span-4 md:justify-end">
          {savedMsg && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {savedMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleSavePrefs()}
            className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
          >
            Salvar ritmo
          </button>
        </div>

        <p className="text-xs text-[var(--ink-muted)] md:col-span-12">{phaseInfo.description}</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Distribuição de hoje */}
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 lg:col-span-5">
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">
            Bloco sugerido para hoje
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Ajustado com base nas suas lacunas recentes e no tempo escolhido
          </p>

          <div className="mt-5 space-y-3">
            {weakPlanSubjects.map((item) => (
              <div
                key={item.subject}
                className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--ink-primary)]">{item.subject}</p>
                  <p className="text-[11px] text-[var(--ink-muted)]">{item.reason}</p>
                </div>
                <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-mono font-bold text-[var(--accent-ink)]">
                  {item.minutes}m
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Flashcards SRS (1, 3, 7, 15, 30 dias) */}
        <section className="flex flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Cards de Revisão ({dueCards.length} para hoje)
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Ciclos de 1, 3, 7, 15 e 30 dias encurtados conforme a prova se aproxima.
              </p>
            </div>

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateCards()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Gerar cards com IA
            </button>
          </div>

          {errorMsg && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </p>
          )}

          {loading ? (
            <div className="mt-6 flex items-center justify-center gap-2 py-12 text-xs text-[var(--ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              Carregando cards...
            </div>
          ) : !activeCard ? (
            <div className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] p-8 text-center">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {cards.length === 0
                  ? 'Nenhum card criado ainda.'
                  : 'Todos os cards de hoje foram revisados!'}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Clique em “Gerar cards com IA” para criar 5 novos cards focados nas suas lacunas.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <button
                type="button"
                onClick={() => setFlipped((prev) => !prev)}
                className="flex min-h-[190px] w-full flex-col justify-between rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/35 p-6 text-left transition hover:border-[var(--accent)]"
              >
                <div className="flex w-full items-center justify-between text-[11px] font-semibold text-[var(--accent-ink)]">
                  <span>
                    {activeCard.subject} • {activeCard.topic}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <RotateCw className="h-3 w-3" />
                    {flipped ? 'Resposta' : 'Pergunta'}
                  </span>
                </div>

                <p className="my-4 text-base leading-relaxed font-medium text-[var(--ink-primary)]">
                  {flipped ? activeCard.back : activeCard.front}
                </p>

                <span className="text-[11px] text-[var(--ink-muted)]">
                  Clique no card para {flipped ? 'ver a pergunta' : 'revelar a resposta'}
                </span>
              </button>

              {flipped && (
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleRate('again')}
                    className="rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    Errei (1 dia)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRate('good')}
                    className="rounded-xl border border-amber-200 bg-amber-50 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Bom
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRate('easy')}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    Fácil
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
