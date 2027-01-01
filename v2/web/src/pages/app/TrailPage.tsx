import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Circle, Loader2, PlayCircle, RotateCcw, TrendingUp } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { LevelDots } from '../../components/study/Levels.tsx';
import { lessonLink } from '../../components/study/lessonLink.ts';
import { useApi } from '../../hooks.ts';
import { api } from '../../services/api.ts';
import type { Confidence, LessonDepth, TopicStatus, Trail, TrailTopic } from '../../types/school.ts';

const DEPTH: Record<LessonDepth, { name: string; why: string }> = {
  rapida: {
    name: 'Aulas rápidas',
    why: 'O tempo é curto: aulas diretas, começando pelo que mais cai.',
  },
  completa: { name: 'Aulas completas', why: 'Teoria, prática e o porquê de cada regra.' },
  detalhada: {
    name: 'Aulas detalhadas',
    why: 'Você tem tempo: cada assunto é ensinado desde o zero, passo a passo.',
  },
};

const STATUS: Record<TopicStatus, { label: string; icon: typeof Circle }> = {
  nova: { label: 'Começar', icon: Circle },
  em_andamento: { label: 'Continuar', icon: PlayCircle },
  avancar: { label: 'Subir de nível', icon: TrendingUp },
  revisar: { label: 'Revisar', icon: RotateCcw },
  concluida: { label: 'Concluída', icon: CheckCircle2 },
  dispensada: { label: 'Você já sabia', icon: CheckCircle2 },
};

const CONFIDENCE: Record<Confidence, string> = { alta: 'alta', media: 'média', baixa: 'baixa' };

/** Rota /estudos/trilha: os tópicos do edital em ordem de estudo. */
export function TrailPage() {
  const { data, error, reload } = useApi(api.school);

  if (error) return <ApiErrorNotice message={error} onRetry={() => void reload()} />;
  if (!data)
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Montando sua trilha…
      </p>
    );
  return <TrailView trail={data} />;
}

function TrailView({ trail }: { trail: Trail }) {
  const { pace, next } = trail;
  const essential = trail.topics.filter((t) => t.essential);
  const extra = trail.topics.filter((t) => !t.essential);
  const percent = Math.round((trail.done / Math.max(1, trail.topics.length)) * 100);

  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-xs font-semibold text-[var(--accent)]">
          {trail.contest ? `${trail.contest.organ} • ${trail.contest.role}` : 'Trilha pela sua área'}
        </p>
        <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">Minha trilha</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          <strong>{DEPTH[pace.depth].name}</strong>, de cerca de {pace.lessonMinutes} minutos.{' '}
          {DEPTH[pace.depth].why}
          {pace.levels > 1 && ' Cada assunto tem três níveis: fundamentos, aprofundamento e prova.'}
        </p>
        {trail.daysLeft === null && (
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            <Link to="/estudos" className="font-semibold text-[var(--accent)] underline">
              Informe a data da prova
            </Link>{' '}
            para as aulas se ajustarem ao seu tempo.
          </p>
        )}
      </header>

      <div>
        <div className="flex justify-between text-xs text-[var(--ink-secondary)]">
          <span>
            {trail.done} de {trail.topics.length} tópicos concluídos
          </span>
          <span>{percent}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Trilha concluída"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]"
        >
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${percent}%` }} />
        </div>
      </div>

      {next && (
        <Link
          to={lessonLink(next)}
          className="flex items-center justify-between gap-4 rounded-3xl bg-[var(--accent)] p-6 text-white transition hover:bg-[var(--accent-hover)]"
        >
          <span>
            <span className="text-xs font-semibold">
              {next.status === 'revisar'
                ? 'Hora de revisar'
                : next.status === 'em_andamento'
                  ? 'Continue de onde parou'
                  : next.status === 'avancar'
                    ? 'Suba de nível'
                    : 'Próxima aula'}
            </span>
            <span className="mt-1 block text-lg leading-tight font-bold">{next.topic}</span>
            <span className="mt-1 block text-sm">{next.subjectName}</span>
          </span>
          <ArrowRight className="h-6 w-6 shrink-0" />
        </Link>
      )}

      <TopicList
        title={extra.length > 0 ? 'Prioridade no tempo que você tem' : 'Todos os tópicos'}
        topics={essential}
      />
      {extra.length > 0 && <TopicList title="Se sobrar tempo" topics={extra} />}

      <p className="text-xs text-[var(--ink-muted)]">
        A porcentagem é a parte esperada da prova: junta o peso no edital e o que já caiu em provas
        antigas. É uma tendência, não uma garantia. Confiança {CONFIDENCE[trail.forecast.confidence]}
        , com {trail.forecast.sample.board}{' '}
        {trail.forecast.sample.board === 1 ? 'questão real' : 'questões reais'} desta banca.
      </p>
    </div>
  );
}

function TopicList({ title, topics }: { title: string; topics: TrailTopic[] }) {
  return (
    <section>
      <h2 className="text-base font-semibold text-[var(--ink-primary)]">{title}</h2>
      <ol className="mt-3 divide-y divide-[var(--border-subtle)] rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
        {topics.map((topic) => {
          const { label, icon: Icon } = STATUS[topic.status];
          return (
            <li key={`${topic.subjectId}|${topic.topic}`}>
              <Link
                to={lessonLink(topic)}
                className="flex items-center gap-4 px-5 py-4 hover:bg-[var(--accent-soft)]/60"
              >
                <Icon aria-hidden className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[var(--ink-primary)]">
                    {topic.topic}
                  </span>
                  <span className="block text-xs text-[var(--ink-secondary)]">
                    {topic.subjectName} • {topic.share.toLocaleString('pt-BR')}% da prova
                  </span>
                  <LevelDots level={topic.level} passed={topic.passed} />
                </span>
                <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{label}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
