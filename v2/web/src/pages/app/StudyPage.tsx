import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Loader2, SlidersHorizontal } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { ForgettingCurve, LearningCurve } from '../../components/study/Charts.tsx';
import { FlashDeck } from '../../components/study/FlashDeck.tsx';
import { PlanBoard } from '../../components/study/PlanBoard.tsx';
import {
  Corrections,
  Countdown,
  EditalMap,
  Suggestions,
  TimerCard,
} from '../../components/study/SideCards.tsx';
import { StudyGoalForm } from '../../components/study/StudyGoalForm.tsx';
import { subjectColors } from '../../components/study/colors.ts';
import { useStudyTimer } from '../../components/study/useStudyTimer.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { api } from '../../services/api.ts';
import type { StudyCard, StudyOverview } from '../../types/mvp.ts';

/** Rota /estudos: plano pelo edital, no ritmo do tempo que falta para a prova. */
export function StudyPage() {
  const { data, error, reload } = useApi(api.study);

  if (error) return <ApiErrorNotice message={error} onRetry={() => void reload()} />;
  if (!data)
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Montando seu plano…
      </p>
    );
  // Outro concurso significa outras disciplinas: recomeça o estado da tela.
  return <StudyBoard key={data.contest?.id ?? 'area'} study={data} reload={reload} />;
}

function StudyBoard({ study, reload }: { study: StudyOverview; reload: () => Promise<void> }) {
  const { student, toggleMark } = useStudentSession();
  const [editing, setEditing] = useState(false);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(study.today);
  const [curve, setCurve] = useState<'aprendizado' | 'memoria'>('aprendizado');
  const [ratedCards, setRatedCards] = useState<Record<string, number>>({});
  // Tempo desta visita, somado ao que o servidor já tinha quando a página abriu.
  const [extra, setExtra] = useState<Record<string, number>>({});

  const addTime = useCallback(
    (id: string, seconds: number) =>
      setExtra((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + seconds })),
    []
  );
  const timer = useStudyTimer(addTime);
  const colors = useMemo(() => subjectColors(study.subjects), [study.subjects]);

  const secondsToday: Record<string, number> = { ...extra };
  for (const t of study.time.today)
    secondsToday[t.subjectId] = (secondsToday[t.subjectId] ?? 0) + t.seconds;
  const extraTotal = Object.values(extra).reduce((a, b) => a + b, 0);

  // Os números acompanham o que o aluno acabou de fazer, sem recarregar tudo.
  const live: StudyOverview = {
    ...study,
    time: {
      ...study.time,
      days: study.time.days.map((d) =>
        d.date === study.today ? { ...d, seconds: d.seconds + extraTotal } : d
      ),
    },
    subjects: study.subjects.map((s) => ({
      ...s,
      cards: { ...s.cards, due: Math.max(0, s.cards.due - (ratedCards[s.id] ?? 0)) },
    })),
  };
  const todayTotal = live.time.days[live.time.days.length - 1].seconds;
  const todayBlocks = study.week.find((d) => d.date === study.today)?.blocks ?? [];
  const timerSubject =
    timer.runningId ?? subjectId ?? todayBlocks[0]?.subjectId ?? study.subjects[0].id;

  const openCards = (id: string) => {
    setSubjectId(id);
    document.getElementById('cards')?.scrollIntoView({ behavior: 'smooth' });
  };
  const onRated = (card: StudyCard) =>
    setRatedCards((prev) => ({ ...prev, [card.subjectId]: (prev[card.subjectId] ?? 0) + 1 }));

  // No computador fica na lateral; em telas menores, sobe para o topo.
  const countdown = (
    <Countdown
      study={study}
      onEdit={() => {
        setEditing(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
    />
  );
  const needsGoal = !study.contest && !study.examDate;

  return (
    <div className="animate-fade-slide space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--accent)]">
            {study.contest ? `${study.contest.organ} • ${study.contest.role}` : 'Plano pela sua área'}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            {study.phase.label}
          </h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--ink-secondary)]">
            {study.phase.summary}
          </p>
        </div>
        {!needsGoal && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Ajustar plano
          </button>
        )}
      </header>

      {(needsGoal || editing) && (
        <StudyGoalForm
          study={study}
          onSaved={() => {
            setEditing(false);
            // O servidor já contém o tempo enviado; zera a soma local para não contar em dobro.
            void reload().then(() => {
              setExtra({});
              setRatedCards({});
            });
          }}
          onCancel={needsGoal ? undefined : () => setEditing(false)}
        />
      )}

      <Link
        to="/estudos/plano"
        className="flex items-center justify-between gap-4 rounded-3xl border-2 border-[var(--accent)] bg-[var(--surface-card)] px-6 py-4 transition hover:bg-[var(--accent-soft)]"
      >
        <span>
          <span className="block text-base font-bold text-[var(--ink-primary)]">
            Meu plano até a prova
          </span>
          <span className="block text-sm text-[var(--ink-secondary)]">
            Mês a mês: o que estudar, quanto tempo e quantos pontos vale cada matéria.
          </span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 text-[var(--accent)]" />
      </Link>

      <Link
        to="/estudos/trilha"
        className="flex items-center justify-between gap-4 rounded-3xl bg-[var(--accent)] px-6 py-5 text-white transition hover:bg-[var(--accent-hover)]"
      >
        <span>
          <span className="block text-base font-bold">Aprender com o livro ilustrado</span>
          <span className="block text-sm">
            Sua trilha pelo edital: páginas com desenhos, exemplos e uma pergunta no fim.
          </span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0" />
      </Link>

      <div className="xl:hidden">{countdown}</div>

      <div className="grid items-start gap-5 xl:grid-cols-[250px_minmax(0,1fr)_270px]">
        <div className="order-1 min-w-0 space-y-5 xl:order-2">
          <PlanBoard
            study={study}
            colors={colors}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            secondsToday={secondsToday}
            runningId={timer.runningId}
            onToggleTimer={timer.toggle}
            onOpenCards={openCards}
          />
          <FlashDeck
            subjects={study.subjects}
            colors={colors}
            subjectId={subjectId}
            onSelectSubject={setSubjectId}
            onRated={onRated}
          />
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                {curve === 'aprendizado' ? 'Curva de aprendizado' : 'Curva da memória'}
              </h2>
              <div className="flex rounded-xl bg-[var(--surface-subtle)] p-1">
                {(['aprendizado', 'memoria'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={curve === id}
                    onClick={() => setCurve(id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      curve === id
                        ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-xs'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {id === 'aprendizado' ? 'Notas' : 'Memória'}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2">
              {curve === 'aprendizado' ? (
                <LearningCurve history={study.history} />
              ) : (
                <ForgettingCurve subjects={study.subjects} colors={colors} subjectId={subjectId} />
              )}
            </div>
          </section>
        </div>

        <aside className="order-2 grid gap-5 sm:grid-cols-2 xl:order-1 xl:grid-cols-1">
          <TimerCard
            study={live}
            colors={colors}
            secondsToday={todayTotal}
            subjectId={timerSubject}
            subjectSeconds={secondsToday[timerSubject] ?? 0}
            running={timer.runningId !== null}
            offline={timer.error}
            onToggle={() => timer.toggle(timerSubject)}
          />
          <Suggestions study={live} onFocus={(s) => openCards(s.id)} />
        </aside>

        <aside className="order-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
          <div className="hidden xl:block">{countdown}</div>
          <EditalMap
            study={live}
            colors={colors}
            selectedId={subjectId}
            onSelect={setSubjectId}
          />
          <Corrections
            items={study.corrections}
            colors={colors}
            reviewedIds={student.reviewedErrorIds}
            onReviewed={(id) => void toggleMark('erro', id)}
          />
        </aside>
      </div>
    </div>
  );
}
