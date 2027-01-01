import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookMarked,
  Flame,
  Newspaper,
  ShieldAlert,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AdaptivePlan } from '../../components/mvp/AdaptivePlan.tsx';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { useApi } from '../../hooks.ts';
import { api, formatDateTime } from '../../services/api.ts';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getExamSlotsForArea } from '../../config/examSlots.ts';

interface RealSubjectMetric {
  subject: string;
  missedCount: number;
  lastBoard: string;
}

/**
 * Rota /evolucao — Painel 100% calculado a partir das provas e histórico reais do aluno.
 */
export function EvolutionDashboardPage() {
  const { student } = useStudentSession();
  const [searchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];
  const areaExams = getExamSlotsForArea(student.area, student.board);
  const nextExam =
    areaExams.find((e) => e.examKind === 'avaliativa_real') ?? areaExams[0];

  const submittedResults = useMemo(
    () => Object.values(student.examResults)
        .filter((r) => r.area === student.area)
        .sort((a, b) => a.completedAt.localeCompare(b.completedAt)),
    [student.area, student.examResults]
  );

  const progress = useApi(api.progress);
  const justPenalized = searchParams.get('penalidade') === 'registrada';

  const avgScore = useMemo(() => {
    if (submittedResults.length === 0) return null;
    const total = submittedResults.reduce((acc, r) => acc + r.scorePercent, 0);
    return Math.round(total / submittedResults.length);
  }, [submittedResults]);

  const totalQuestionsAnswered = useMemo(
    () => submittedResults.reduce((acc, r) => acc + r.totalQuestions, 0),
    [submittedResults]
  );

  // Agrupa lacunas reais por disciplina para mostrar onde focar
  const weakSubjects = useMemo<RealSubjectMetric[]>(() => {
    const map = new Map<string, RealSubjectMetric>();
    for (const res of submittedResults) {
      for (const diag of res.wrongDiagnoses) {
        const existing = map.get(diag.subject);
        if (existing) {
          existing.missedCount += 1;
        } else {
          map.set(diag.subject, {
            subject: diag.subject,
            missedCount: 1,
            lastBoard: res.board,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.missedCount - a.missedCount);
  }, [submittedResults]);

  const maxMisses = weakSubjects[0]?.missedCount ?? 1;

  return (
    <div className="animate-fade-slide space-y-6">
      {/* Banner imediato se o aluno acabou de abandonar uma prova oficial */}
      {justPenalized && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Penalidade registrada por desistência em simulado</p>
            <p className="mt-0.5 text-xs text-red-800">
              O abandono anterior foi registrado (-15 pontos de constância). Retome um treino menor
              quando estiver pronto para ir até o fim.
            </p>
          </div>
        </div>
      )}

      {/* Saudação objetiva */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Painel de Evolução • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Bom foco hoje, {student.name.split(' ')[0]}.
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Alvo: <strong className="text-[var(--ink-primary)]">{student.targetConcurso}</strong>{' '}
            • Banca {student.board} • Nível <span className="capitalize">{student.level}</span>
          </p>
        </div>

        <Link
          to={`/prova/${nextExam.id}`}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
        >
          Iniciar simulado
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      {/* KPIs 100% reais */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">Média de Acertos</span>
            <BarChart3 className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">
            {avgScore === null ? '—' : `${avgScore}%`}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {totalQuestionsAnswered > 0
              ? `${totalQuestionsAnswered} questões resolvidas`
              : 'Faça sua primeira prova'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">Constância Ativa</span>
            <Flame className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">
            {student.streakDays} {student.streakDays === 1 ? 'dia' : 'dias'}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Índice: {student.integrityScore}/100
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">Provas Concluídas</span>
            <Target className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">
            {submittedResults.length}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {submittedResults.length > 0
              ? `Última nota: ${submittedResults[submittedResults.length - 1].scorePercent}%`
              : 'Nenhuma concluída ainda'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">
              Disciplina de Prova
            </span>
            {student.penalties.filter((p) => p.penaltyPoints < 0).length > 0 ? (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            )}
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">
            {student.penalties.filter((p) => p.penaltyPoints < 0).length === 0
              ? 'Limpa'
              : `${student.penalties.filter((p) => p.penaltyPoints < 0).length}`}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {student.penalties.filter((p) => p.penaltyPoints < 0).length === 0
              ? 'Zero abandonos registrados'
              : 'Desistência(s) em simulado'}
          </p>
        </div>
      </section>

      {progress.error && (
        <ApiErrorNotice message={progress.error} onRetry={() => void progress.reload()} />
      )}
      {progress.data && <AdaptivePlan progress={progress.data} />}

      {/* Grade principal: Pontos de atenção + Histórico */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Pontos de Atenção ({areaMeta.shortName})
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Calculado automaticamente a partir dos erros nas suas provas
              </p>
            </div>
            <Link
              to="/caderno-de-erros"
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Revisar lacunas →
            </Link>
          </div>

          {weakSubjects.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] p-6 text-center">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {submittedResults.length === 0
                  ? 'Conclua seu primeiro treino ou simulado para gerar seu mapa real.'
                  : 'Nenhuma lacuna aberta nas provas concluídas até agora.'}
              </p>
              <Link
                to="/provas"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Escolher prova
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {weakSubjects.map((subj) => {
                const widthPercent = Math.max(15, Math.round((subj.missedCount / maxMisses) * 100));
                return (
                  <div key={subj.subject} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {subj.subject}
                      </span>
                      <span className="text-[var(--ink-muted)]">
                        {subj.missedCount}{' '}
                        {subj.missedCount === 1 ? 'erro recente' : 'erros recentes'} • {subj.lastBoard}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                        style={{ width: `${widthPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Coluna Direita: Provas Recentes + Penalidades + Atalhos */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6">
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              Histórico de Provas & Disciplina
            </h2>

            {submittedResults.length > 0 ? (
              <div className="mt-4 space-y-2.5">
                {submittedResults.map((res) => (
                  <Link
                    key={res.examId}
                    to={`/prova/${res.examId}/resultado`}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 py-3 transition hover:border-[var(--accent-border)]"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                        {res.examTitle}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {res.correctCount}/{res.totalQuestions} acertos • {formatDateTime(res.completedAt)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-ink)]">
                      {res.scorePercent}%
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-xs text-[var(--ink-muted)]">
                Suas provas concluídas aparecerão listadas aqui automaticamente.
              </p>
            )}

            {student.penalties.filter((p) => p.penaltyPoints < 0).length > 0 ? (
              <div className="mt-4 space-y-2">
                <p className="text-[11px] font-semibold tracking-wide text-red-700 uppercase">
                  Penalidades Registradas
                </p>
                {student.penalties
                  .filter((p) => p.penaltyPoints < 0)
                  .map((pen) => (
                    <div
                      key={pen.id}
                      className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-red-900">
                        <span className="truncate pr-2">{pen.examTitle}</span>
                        <span className="shrink-0 text-red-700">{pen.penaltyPoints} pts</span>
                      </div>
                      <p className="mt-1 text-[11px] text-red-800">
                        Abandonada em {formatDateTime(pen.abandonedAt)} ({pen.answeredCount}/{pen.totalQuestions}{' '}
                        respondidas)
                      </p>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-3 text-xs text-emerald-900">
                Nenhuma penalidade de abandono registrada.
              </div>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/jornal"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 transition hover:border-[var(--accent-border)]"
            >
              <Newspaper className="h-5 w-5 text-[var(--accent)]" />
              <p className="mt-2.5 text-xs font-semibold text-[var(--ink-primary)]">
                Jornal de {areaMeta.shortName}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                Leis e editais revisados
              </p>
            </Link>

            <Link
              to="/caderno-de-erros"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 transition hover:border-[var(--accent-border)]"
            >
              <BookMarked className="h-5 w-5 text-[var(--accent)]" />
              <p className="mt-2.5 text-xs font-semibold text-[var(--ink-primary)]">
                Caderno de Erros
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                Revisão das suas lacunas
              </p>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
