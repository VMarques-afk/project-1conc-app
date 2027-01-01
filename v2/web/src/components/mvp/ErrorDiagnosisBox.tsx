import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Target,
  Wrench,
} from 'lucide-react';
import type { WrongQuestionDiagnosis } from '../../types/mvp.ts';

interface ErrorDiagnosisBoxProps {
  wrongDiagnoses: WrongQuestionDiagnosis[];
}

function answerText(item: WrongQuestionDiagnosis): string {
  const option = item.options.find((o) => o.id === item.correctOptionId);
  return option ? `${option.id}) ${option.text}` : item.correctOptionId;
}

/**
 * Componente "Mini-Box de Diagnóstico de Erros":
 * Lista objetivamente cada questão errada e o plano cirúrgico para corrigir a lacuna.
 */
export function ErrorDiagnosisBox({ wrongDiagnoses }: ErrorDiagnosisBoxProps) {
  if (wrongDiagnoses.length === 0) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
              Mini-Box de Diagnóstico de Erros
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-emerald-950">
              Nenhuma lacuna detectada nesta bateria
            </h2>
            <p className="mt-1 text-sm text-emerald-900/80">
              Você gabaritou todas as questões. O algoritmo adaptativo elevará a dificuldade do
              próximo simulado para testar nuances mais profundas da banca.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Mini-Box de Diagnóstico de Erros"
      className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-xs"
    >
      {/* Header da Mini-Box */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Target className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-[var(--accent)] uppercase">
              Mini-Box de Diagnóstico de Erros
            </p>
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              {wrongDiagnoses.length}{' '}
              {wrongDiagnoses.length === 1 ? 'lacuna mapeada' : 'lacunas mapeadas'} para correção
              imediata
            </h2>
          </div>
        </div>

        <Link
          to="/caderno-de-erros"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
        >
          Abrir Caderno de Erros
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Lista de questões erradas */}
      <div className="divide-y divide-[var(--border-subtle)]">
        {wrongDiagnoses.map((item) => (
          <article key={item.questionId} className="space-y-3 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Questão {item.questionNumber}
                </span>
                <span className="text-xs font-semibold text-[var(--ink-primary)]">
                  {item.subject}
                </span>
                <span className="text-xs text-[var(--ink-muted)]">• {item.topic}</span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-zinc-600">
                  Marcada: <strong>{item.selectedOptionId ?? 'Em branco'}</strong>
                </span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700">
                  Gabarito: <strong>{item.correctOptionId}</strong>
                </span>
              </div>
            </div>

            <p className="whitespace-pre-line text-sm text-[var(--ink-secondary)]">{item.statement}</p>

            {/* Diagnóstico + Como corrigir */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5">
                <p className="text-[11px] font-semibold tracking-wide text-amber-900 uppercase">
                  Causa provável do erro
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-950/90">
                  {item.diagnosis}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--accent-ink)] uppercase">
                  <Wrench className="h-3.5 w-3.5" />
                  Comentário do gabarito
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                  {item.commentary ?? `Resposta certa: ${answerText(item)}`}
                </p>
              </div>
            </div>

            {(item.sources.length > 0 || (item.aiGenerated && !item.humanReviewed)) && (
              <div className="space-y-1 pt-1 text-xs text-[var(--ink-muted)]">
                {item.sources.length > 0 && (
                  <p className="flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    Fontes: {item.sources.join('; ')}
                  </p>
                )}
                {item.aiGenerated && !item.humanReviewed && (
                  <p>Questão elaborada por IA, com conferência automática e sem revisão humana.</p>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
