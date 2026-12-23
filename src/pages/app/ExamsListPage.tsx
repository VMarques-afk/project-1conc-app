import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Compass,
  FileCheck2,
  PenTool,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getExamsForArea } from '../../mocks/exams.ts';
import { SubjectInterestSelector } from '../../components/mvp/SubjectInterestSelector.tsx';

/**
 * Rota /provas — Central Organizada em 2 Categorias Distintas:
 * 1) Provas de Teste / Orientativas (criadas pelo desenvolvimento do aluno, flexíveis)
 * 2) Provas Avaliativas Reais (fiel à banca e edital, com processo punitivo ao abandonar)
 * + Atalho direto para Prova Discursiva / Redação (Computador ou Manuscrita com critérios)
 */
export function ExamsListPage() {
  const { student, updateSelectedSubjects } = useStudentSession();
  const areaMeta = AREA_CATALOG[student.area];
  const exams = getExamsForArea(student.area);

  const orientativeExams = exams.filter(
    (e) => e.isDiagnostic || e.category === 'revisao' || e.examKind === 'orientativa'
  );
  const realEvaluationExams = exams.filter(
    (e) => !e.isDiagnostic && e.category !== 'revisao' && e.examKind !== 'orientativa'
  );

  return (
    <div className="animate-fade-slide space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Central de Provas • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Provas Orientativas & Avaliativas Reais
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Separação clara entre testes de evolução pessoal e simulados oficiais de concurso com regra blindada.
          </p>
        </div>

        {/* Placar de Integridade do Candidato */}
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs">
          <div>
            <p className="text-[10px] font-bold uppercase text-[var(--ink-muted)]">
              Índice de Constância
            </p>
            <p
              className={`font-mono text-base font-black ${
                student.integrityScore >= 85
                  ? 'text-emerald-600'
                  : student.integrityScore >= 60
                    ? 'text-amber-600'
                    : 'text-red-600'
              }`}
            >
              {student.integrityScore}/100
            </p>
          </div>
          <div className="h-7 w-px bg-[var(--border-subtle)]" />
          <div>
            <p className="text-[10px] font-bold uppercase text-[var(--ink-muted)]">
              Abandonos
            </p>
            <p className="font-mono text-base font-black text-[var(--ink-primary)]">
              {student.penalties.filter((p) => p.penaltyPoints < 0).length}
            </p>
          </div>
        </div>
      </div>

      {/* Seletor de matérias de interesse para guiar Provas Orientativas */}
      <SubjectInterestSelector
        area={student.area}
        selectedSubjects={student.selectedSubjects}
        onChange={updateSelectedSubjects}
        compact
      />

      {/* ATALHO DE REDAÇÃO (COMPUTADOR + MANUSCRITA COM CRITÉRIOS RÍGIDOS) */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
            <PenTool className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              Prova Discursiva & Redação ({student.board})
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Escolha entre <strong>digitar no computador</strong> (Modo Prova Real sem corretor) ou{' '}
              <strong>enviar foto manuscrita</strong> (validação rígida de nitidez, iluminação e resolução antes da avaliação).
            </p>
          </div>
        </div>

        <Link
          to="/redacao"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
        >
          Abrir Estúdio de Redação
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* SEÇÃO 1: PROVAS ORIENTATIVAS (TESTES DE DESENVOLVIMENTO) */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              1. Provas de Teste (Orientativas do Seu Desenvolvimento)
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Geradas conforme seu nível ({student.level}) e matérias selecionadas — foco em mapear lacunas e calibrar seu plano.
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {orientativeExams.map((exam) => {
            const previousResult = student.examResults[exam.id];

            return (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-3xl border border-emerald-200 bg-[var(--surface-card)] p-6 transition hover:border-emerald-400 hover:shadow-md hover:shadow-black/4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                      <Compass className="h-3.5 w-3.5" />
                      Prova Orientativa (Sem Punição)
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      Banca {exam.board}
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-semibold text-[var(--ink-primary)]">
                    {exam.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {exam.subtitle}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                      {exam.questions.length} questões
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-emerald-600" />
                      Sugerido: {exam.durationMinutes} min
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  {previousResult ? (
                    <Link
                      to={`/prova/${exam.id}/resultado`}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Último diagnóstico: {previousResult.scorePercent}% →
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">Ainda não realizado</span>
                  )}

                  <Link
                    to={exam.isDiagnostic ? '/diagnostico' : `/prova/${exam.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    {previousResult ? 'Refazer Teste' : 'Iniciar Teste Orientativo'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* SEÇÃO 2: PROVAS AVALIATIVAS REAIS (CONCURSO + PUNIÇÃO DE ABANDONO) */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-red-600" />
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              2. Provas Avaliativas Reais (Padrão Concurso Blindado)
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Construídas conforme os requisitos oficiais da banca. Abandonar no meio aplica penalidade imediata (-15 pts de constância + registro no banco).
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {realEvaluationExams.map((exam) => {
            const previousResult = student.examResults[exam.id];

            return (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 transition hover:border-red-300 hover:shadow-md hover:shadow-black/4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Avaliativa Real • Punição (-15) ao Abandonar
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      Banca {exam.board}
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-semibold text-[var(--ink-primary)]">
                    {exam.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {exam.subtitle}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <FileCheck2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {exam.questions.length} questões
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Tempo oficial: {exam.durationMinutes} min
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  {previousResult ? (
                    <Link
                      to={`/prova/${exam.id}/resultado`}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Última nota: {previousResult.scorePercent}% →
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">Ainda não realizado</span>
                  )}

                  <Link
                    to={`/prova/${exam.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    {previousResult ? 'Refazer Prova Real' : 'Entrar no Modo Prova'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
