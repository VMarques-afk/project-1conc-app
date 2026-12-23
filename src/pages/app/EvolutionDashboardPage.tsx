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
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getExamsForArea } from '../../mocks/exams.ts';
import { MOCK_EVOLUTION_BY_AREA } from '../../mocks/studyHub.ts';

/**
 * Rota /evolucao — Painel de Evolução (Hub Principal Pós-Login)
 */
export function EvolutionDashboardPage() {
  const { student } = useStudentSession();
  const [searchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];
  const subjects = MOCK_EVOLUTION_BY_AREA[student.area];
  const areaExams = getExamsForArea(student.area);
  const nextExam = areaExams.find((e) => !e.isDiagnostic) ?? areaExams[0];
  const submittedResults = Object.values(student.examResults);

  const justPenalized = searchParams.get('penalidade') === 'registrada';

  const avgMastery = Math.round(
    subjects.reduce((acc, item) => acc + item.masteryPercent, 0) / subjects.length
  );

  return (
    <div className="animate-fade-slide space-y-6">
      {/* Banner imediato se o aluno acabou de abandonar uma prova */}
      {justPenalized && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Penalidade registrada por desistência em prova</p>
            <p className="mt-0.5 text-xs text-red-800">
              O abandono anterior foi gravado no seu Histórico de Disciplina (-15 pontos de
              constância). Retome um bloco menor quando estiver pronto para ir até o fim.
            </p>
          </div>
        </div>
      )}

      {/* Saudação calma e objetiva */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Painel de Evolução • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Bom foco hoje, {student.name.split(' ')[0]}.
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Alvo ativo: <strong className="text-[var(--ink-primary)]">{student.targetConcurso}</strong>{' '}
            • Banca {student.board} • Nível{' '}
            <span className="capitalize">{student.level}</span>
          </p>
        </div>

        <Link
          to={`/prova/${nextExam.id}`}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
        >
          Iniciar Simulado Blindado
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      {/* KPIs essenciais */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">Domínio Médio</span>
            <BarChart3 className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">{avgMastery}%</p>
          <p className="mt-1 text-xs text-emerald-700">+5,2% nos últimos 14 dias</p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">Constância Ativa</span>
            <Flame className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">
            {student.streakDays} dias
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">Meta semanal: 6 de 7 dias</p>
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
              : 'Pronto para o próximo simulado'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ink-muted)]">
              Disciplina de Prova
            </span>
            {student.penalties.length > 0 ? (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            )}
          </div>
          <p className="mt-2 text-3xl font-bold text-[var(--ink-primary)]">
            {student.penalties.length === 0 ? 'Limpa' : `${student.penalties.length}`}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {student.penalties.length === 0
              ? 'Zero abandonos registrados'
              : 'Desistência(s) penalizada(s)'}
          </p>
        </div>
      </section>

      {/* Grade principal: Disciplinas + Atalhos de Janela */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Domínio por Disciplina */}
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Domínio por Disciplina ({areaMeta.shortName})
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Calibrado automaticamente com base nos seus erros e simulados
              </p>
            </div>
            <Link
              to="/caderno-de-erros"
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Revisar lacunas →
            </Link>
          </div>

          <div className="mt-6 space-y-5">
            {subjects.map((subj) => (
              <div key={subj.subject} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ink-primary)]">{subj.subject}</span>
                  <span className="text-[var(--ink-muted)]">
                    {subj.questionsSolved} qst •{' '}
                    <strong className="text-[var(--ink-primary)]">{subj.masteryPercent}%</strong>{' '}
                    <span className="text-emerald-700">({subj.trend})</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                    style={{ width: `${subj.masteryPercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Coluna Direita: Provas Recentes + Penalidades + Acesso rápido */}
        <div className="space-y-6 lg:col-span-5">
          {/* Últimos Resultados */}
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6">
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              Histórico de Provas & Disciplina
            </h2>

            {submittedResults.length > 0 && (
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
                        {res.correctCount}/{res.totalQuestions} acertos • {res.completedAt}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-ink)]">
                      {res.scorePercent}%
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {/* Registro de Penalidades por Abandono */}
            {student.penalties.length > 0 ? (
              <div className="mt-4 space-y-2">
                <p className="text-[11px] font-semibold tracking-wide text-red-700 uppercase">
                  Penalidades Registradas
                </p>
                {student.penalties.map((pen) => (
                  <div
                    key={pen.id}
                    className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-red-900">
                      <span className="truncate pr-2">{pen.examTitle}</span>
                      <span className="shrink-0 text-red-700">{pen.penaltyPoints} pts</span>
                    </div>
                    <p className="mt-1 text-[11px] text-red-800">
                      Abandonada em {pen.abandonedAt} ({pen.answeredCount}/{pen.totalQuestions}{' '}
                      respondidas)
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-3 text-xs text-emerald-900">
                Nenhuma penalidade de abandono. Continue concluindo 100% das provas iniciadas.
              </div>
            )}
          </section>

          {/* Atalhos diretos */}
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
                Notícias filtradas sem ruído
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
                Lacunas prontas para revisão
              </p>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
