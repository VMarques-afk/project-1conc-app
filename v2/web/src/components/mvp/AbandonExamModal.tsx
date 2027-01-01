import { AlertTriangle, Compass, ShieldAlert } from 'lucide-react';
import type { ExamKind } from '../../types/mvp.ts';

interface AbandonExamModalProps {
  isOpen: boolean;
  examTitle: string;
  answeredCount: number;
  totalQuestions: number;
  examKind?: ExamKind;
  error?: string;
  onCancel: () => void;
  onConfirmAbandon: () => void;
}

export function AbandonExamModal({
  isOpen,
  examTitle,
  answeredCount,
  totalQuestions,
  examKind = 'avaliativa_real',
  error,
  onCancel,
  onConfirmAbandon,
}: AbandonExamModalProps) {
  if (!isOpen) return null;

  const isPunitive = examKind === 'avaliativa_real';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="abandon-exam-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div
        className={`animate-fade-slide w-full max-w-lg overflow-hidden rounded-2xl border bg-white shadow-2xl ${
          isPunitive ? 'border-red-200' : 'border-emerald-200'
        }`}
      >
        {/* Faixa de alerta */}
        <div
          className={`flex items-center gap-3 border-b px-6 py-4 ${
            isPunitive
              ? 'border-red-100 bg-red-50'
              : 'border-emerald-100 bg-emerald-50'
          }`}
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${
              isPunitive ? 'bg-red-600' : 'bg-emerald-600'
            }`}
          >
            {isPunitive ? (
              <ShieldAlert className="h-5 w-5" />
            ) : (
              <Compass className="h-5 w-5" />
            )}
          </div>
          <div>
            <p
              className={`text-xs font-semibold tracking-wider uppercase ${
                isPunitive ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {isPunitive
                ? 'Aviso Severo • Prova Avaliativa Real'
                : 'Prova Orientativa • Sem Penalidade'}
            </p>
            <h2
              id="abandon-exam-title"
              className={`text-base font-bold ${
                isPunitive ? 'text-red-950' : 'text-emerald-950'
              }`}
            >
              {isPunitive
                ? 'Abandonar prova gera penalidade no histórico'
                : 'Deseja pausar e sair deste teste orientativo?'}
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

          {isPunitive ? (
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
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
              Por ser uma <strong>prova de teste / orientativa</strong>, sair agora{' '}
              <strong>não desconta pontos de constância</strong> do seu índice. Ainda assim,
              concluir o teste gera seu diagnóstico completo de lacunas.
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="px-6 pb-4 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}

        {/* Ações */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-zinc-100 bg-zinc-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onConfirmAbandon}
            className={`rounded-xl border bg-white px-4 py-2.5 text-xs font-semibold transition ${
              isPunitive
                ? 'border-red-300 text-red-700 hover:bg-red-600 hover:text-white'
                : 'border-zinc-300 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            {isPunitive
              ? 'Confirmar Desistência (Registrar Penalidade)'
              : 'Sair sem Penalidade'}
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
