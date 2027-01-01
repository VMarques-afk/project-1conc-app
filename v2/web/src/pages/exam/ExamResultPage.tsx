import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Clock,
  FileCheck2,
  RotateCcw,
} from 'lucide-react';
import { formatDateTime } from '../../services/api.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getExamSlotById } from '../../config/examSlots.ts';
import { ErrorDiagnosisBox } from '../../components/mvp/ErrorDiagnosisBox.tsx';

/**
 * Rota /prova/:id/resultado (dentro de AppLayout)
 * Exibe a nota consolidada e o componente "Mini-Box de Diagnóstico de Erros"
 * listando todas as questões erradas e como corrigir cada lacuna.
 */
export function ExamResultPage() {
  const { id } = useParams();
  const { student } = useStudentSession();

  const result = id ? student.examResults[id] : undefined;
  const fallbackExam = id ? getExamSlotById(id, student.area, student.board) : undefined;

  if (!result) {
    return (
      <div className="animate-fade-slide mx-auto max-w-2xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center">
        <FileCheck2 className="mx-auto h-10 w-10 text-[var(--accent)]" />
        <h1 className="font-editorial mt-4 text-2xl text-[var(--ink-primary)]">
          Resultado ainda não registrado
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          {fallbackExam
            ? `Finalize "${fallbackExam.title}" para gerar sua nota e o diagnóstico de erros.`
            : 'Inicie uma prova ou o teste diagnóstico para visualizar o relatório completo.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to={fallbackExam ? `/prova/${fallbackExam.id}` : '/provas'}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Ir para Prova
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  const areaMeta = AREA_CATALOG[result.area];
  const minutes = Math.floor(result.elapsedSeconds / 60);
  const seconds = result.elapsedSeconds % 60;
  const formattedTime = `${minutes}m ${String(seconds).padStart(2, '0')}s`;

  const performanceTone =
    result.scorePercent >= 75
      ? 'Excelente consistência'
      : result.scorePercent >= 50
      ? 'Base sólida com lacunas pontuais'
      : 'Prioridade alta em revisão de base';

  return (
    <div className="animate-fade-slide space-y-6">
      {/* Cabeçalho com Nota Consolidada */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-ink)]">
                {result.isDiagnostic ? 'Diagnóstico Concluído' : 'Prova Finalizada'}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">
                {areaMeta.name} • Banca {result.board} • {formatDateTime(result.completedAt)}
              </span>
            </div>
            <h1 className="font-editorial text-2xl text-[var(--ink-primary)] sm:text-3xl">
              {result.examTitle}
            </h1>
            <p className="text-sm text-[var(--ink-secondary)]">{performanceTone}</p>
          </div>

          {/* Nota Principal */}
          <div className="flex items-center gap-4 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 px-6 py-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)] text-white">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-[var(--accent-ink)] uppercase">
                Nota Final
              </p>
              <p className="text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
                {result.scorePercent}%
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {result.correctCount} de {result.totalQuestions} acertos
              </p>
              {result.penaltyFactor > 0 && (
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Nota líquida: cada erro anula um acerto
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Métricas complementares */}
        <div className="mt-6 grid gap-3 border-t border-[var(--border-subtle)] pt-5 sm:grid-cols-3">
          <div className="rounded-xl bg-[var(--surface-subtle)] px-4 py-3">
            <p className="text-[11px] text-[var(--ink-muted)]">Tempo de prova</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)]">
              <Clock className="h-4 w-4 text-[var(--accent)]" />
              {formattedTime}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-subtle)] px-4 py-3">
            <p className="text-[11px] text-[var(--ink-muted)]">Lacunas Detectadas</p>
            <p className="mt-1 text-sm font-semibold text-[var(--ink-primary)]">
              {result.wrongCount} {result.wrongCount === 1 ? 'erro' : 'erros'} •{' '}
              {result.blankCount} em branco
            </p>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-4 py-3">
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">Próximo passo</p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--ink-primary)]">
                Plano adaptado no Painel
              </p>
            </div>
            <Link
              to="/evolucao"
              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              Ver Evolução
            </Link>
          </div>
        </div>
      </section>

      {/* Componente Obrigatório: Mini-Box de Diagnóstico de Erros */}
      <ErrorDiagnosisBox wrongDiagnoses={result.wrongDiagnoses} />

      {/* Ações secundárias */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Link
          to={result.isDiagnostic ? '/diagnostico' : `/prova/${result.examId}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Refazer prova
        </Link>

        <div className="flex items-center gap-2.5">
          <Link
            to="/jornal"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
          >
            Ler Jornal de {areaMeta.shortName}
          </Link>
          <Link
            to="/provas"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Explorar Mais Provas
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
