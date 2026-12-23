import { AlertTriangle, ShieldAlert } from 'lucide-react';

interface AbandonExamModalProps {
  isOpen: boolean;
  examTitle: string;
  answeredCount: number;
  totalQuestions: number;
  onCancel: () => void;
  onConfirmAbandon: () => void;
}

export function AbandonExamModal({
  isOpen,
  examTitle,
  answeredCount,
  totalQuestions,
  onCancel,
  onConfirmAbandon,
}: AbandonExamModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="abandon-exam-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div className="animate-fade-slide w-full max-w-lg overflow-hidden rounded-2xl border border-red-200 bg-white shadow-2xl">
        {/* Faixa severa de alerta */}
        <div className="flex items-center gap-3 border-b border-red-100 bg-red-50 px-6 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-red-700 uppercase">
              Aviso Severo • Modo Prova Blindado
            </p>
            <h2 id="abandon-exam-title" className="text-base font-bold text-red-950">
              Abandonar prova gera penalidade no histórico
            </h2>
          </div>
        </div>

        {/* Corpo */}
        <div className="space-y-4 px-6 py-5 text-sm leading-relaxed text-zinc-700">
          <p>
            Você está tentando sair de <strong className="text-zinc-950">{examTitle}</strong> com{' '}
            <strong className="text-zinc-950">
              {answeredCount} de {totalQuestions}
            </strong>{' '}
            questões respondidas.
          </p>

          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div className="space-y-1">
              <p className="font-semibold">Consequências registradas automaticamente:</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  A desistência ficará gravada de forma permanente no seu{' '}
                  <strong>Histórico de Disciplina</strong>.
                </li>
                <li>
                  Será aplicada penalidade de <strong>-15 pontos de constância</strong> no seu Painel
                  de Evolução.
                </li>
                <li>
                  O progresso desta tentativa será descartado sem geração do diagnóstico de lacunas.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Ações */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-zinc-100 bg-zinc-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onConfirmAbandon}
            className="rounded-xl border border-red-300 bg-white px-4 py-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-600 hover:text-white"
          >
            Confirmar Desistência (Registrar Penalidade)
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
          >
            Voltar e Concluir Prova
          </button>
        </div>
      </div>
    </div>
  );
}
