import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Compass,
  FileCheck2,
  PenTool,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getExamsForArea } from '../../mocks/exams.ts';
import { SubjectInterestSelector } from '../../components/mvp/SubjectInterestSelector.tsx';

/**
 * Rota /provas — Organizada em 3 categorias claras para cada aluno:
 * 1) Provas de Teste (Orientativas, baseadas na evolução do aluno)
 * 2) Provas Não Oficiais (Treino livre, peso 1×, sem penalidade)
 * 3) Provas Oficiais com Peso (Padrão da banca, peso 2×, -15 pts se abandonar)
 */
export function ExamsListPage() {
  const { student, updateSelectedSubjects } = useStudentSession();
  const areaMeta = AREA_CATALOG[student.area];
  const exams = getExamsForArea(student.area);

  const testExams = exams.filter(
    (e) => e.isDiagnostic || e.category === 'revisao' || e.examKind === 'orientativa'
  );
  const officialExams = exams.filter(
    (e) => !e.isDiagnostic && e.category !== 'revisao' && e.examKind !== 'orientativa'
  );

  // Provas Não Oficiais dedicadas para treino livre (peso 1×)
  const unofficialExams = [
    {
      id: `nao-oficial-rapida-${student.area}`,
      title: `Treino Livre — ${areaMeta.shortName}`,
      subtitle: 'Bloco prático da sua área para ganhar ritmo sem pressão.',
      durationMinutes: 30,
      questionCount: 15,
    },
    {
      id: `nao-oficial-mista-${student.area}`,
      title: `Bateria Mista — ${student.board}`,
      subtitle: 'Mistura de conteúdos essenciais e específicos no estilo da banca.',
      durationMinutes: 45,
      questionCount: 20,
    },
  ];

  return (
    <div className="animate-fade-slide space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Provas • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Provas de Teste, Não Oficiais e Oficiais
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Pratique no seu ritmo ou encare uma prova oficial com peso real no seu histórico.
          </p>
        </div>

        {/* Constância */}
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs">
          <div>
            <p className="text-[10px] font-bold uppercase text-[var(--ink-muted)]">
              Constância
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

      <SubjectInterestSelector
        area={student.area}
        selectedSubjects={student.selectedSubjects}
        onChange={updateSelectedSubjects}
        compact
      />

      {/* Redação */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
            <PenTool className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              Redação & Discursiva ({student.board})
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Escreva no computador ou envie uma foto da folha manuscrita para receber correção.
            </p>
          </div>
        </div>

        <Link
          to="/redacao"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
        >
          Abrir Redação
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* 1. PROVAS DE TESTE */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              1. Provas de Teste (Orientativas)
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Criadas conforme seu nível ({student.level}) e matérias escolhidas — sem penalidade.
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {testExams.map((exam) => {
            const previousResult = student.examResults[exam.id];

            return (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-3xl border border-emerald-200 bg-[var(--surface-card)] p-6 transition hover:border-emerald-400 hover:shadow-md hover:shadow-black/4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <Compass className="h-3.5 w-3.5" />
                      Prova de Teste
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      {exam.board}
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
                      {exam.isDiagnostic ? 10 : 15} questões
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-emerald-600" />
                      {exam.isDiagnostic ? 25 : 30} min
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  {previousResult ? (
                    <Link
                      to={`/prova/${exam.id}/resultado`}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Último resultado: {previousResult.scorePercent}% →
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">Ainda não feita</span>
                  )}

                  <Link
                    to={exam.isDiagnostic ? '/diagnostico' : `/prova/${exam.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    {previousResult ? 'Refazer teste' : 'Iniciar teste'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 2. PROVAS NÃO OFICIAIS */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-sky-600" />
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              2. Provas Não Oficiais (Treino Livre • Peso 1×)
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Para praticar com liberdade e ganhar ritmo antes da prova oficial. Sem penalidade.
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {unofficialExams.map((exam) => {
            const previousResult = student.examResults[exam.id];

            return (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-3xl border border-sky-200 bg-[var(--surface-card)] p-6 transition hover:border-sky-400 hover:shadow-md hover:shadow-black/4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                      <Sparkles className="h-3.5 w-3.5" />
                      Não Oficial • Peso 1×
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      {student.board}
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
                      <FileCheck2 className="h-3.5 w-3.5 text-sky-600" />
                      {exam.questionCount} questões
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-sky-600" />
                      {exam.durationMinutes} min
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  {previousResult ? (
                    <Link
                      to={`/prova/${exam.id}/resultado`}
                      className="text-xs font-semibold text-sky-700 hover:underline"
                    >
                      Última nota: {previousResult.scorePercent}% →
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">Pronta para começar</span>
                  )}

                  <Link
                    to={`/prova/${exam.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-700"
                  >
                    {previousResult ? 'Refazer treino' : 'Abrir treino livre'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. PROVAS OFICIAIS (COM PESO 2×) */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-red-600" />
          <div>
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              3. Provas Oficiais (Com Peso 2×)
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              No formato oficial da banca {student.board}. Sair antes de finalizar desconta 15 pontos
              de constância.
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {officialExams.map((exam) => {
            const previousResult = student.examResults[exam.id];

            return (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 transition hover:border-red-300 hover:shadow-md hover:shadow-black/4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Oficial • Peso 2×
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
                      30 questões
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Tempo oficial: 60 min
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
                    <span className="text-xs text-[var(--ink-muted)]">Ainda não feita</span>
                  )}

                  <Link
                    to={`/prova/${exam.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    {previousResult ? 'Refazer oficial' : 'Iniciar prova oficial'}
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
