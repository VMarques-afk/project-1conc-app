import React from 'react';
import {
  BellRing,
  Check,
  ExternalLink,
  Flame,
  Scale,
} from 'lucide-react';
import type { PostStudyLegislativeNotification } from '../engine/legislativeAlertMatcher.ts';

export interface LegislativeUpdateBannerProps {
  notifications: PostStudyLegislativeNotification[];
  isGeneratingQuiz: boolean;
  onRetrainUpdatedSubject: (subjectId: string, alertId: string) => void;
  onDismissAlert: (alertId: string) => void;
}

/**
 * Banner Inteligente de Atualização Legislativa Pós-Estudo:
 * Sobe automaticamente no topo da Home SOMENTE quando uma norma capturada do Senado/Câmara
 * alterou uma disciplina/tópico DEPOIS da data em que o aluno já havia estudado aquele conteúdo!
 */
export const LegislativeUpdateBanner: React.FC<LegislativeUpdateBannerProps> = ({
  notifications,
  isGeneratingQuiz,
  onRetrainUpdatedSubject,
  onDismissAlert,
}) => {
  if (notifications.length === 0) {
    return null;
  }

  return (
    <section className="bg-[#161F30] border-2 border-amber-500/60 rounded-2xl p-5 shadow-2xl shadow-amber-500/10 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center animate-pulse">
            <BellRing className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black text-white">
                Alerta de Lei Atualizada Pós-Estudo ({notifications.length})
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-500 text-[#0B0F17]">
                Pulso Senado Federal
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Detectamos mudanças oficiais em matérias que você já havia estudado anteriormente — revise para atualizar sua memória!
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {notifications.map((notif) => {
          const { alert } = notif;
          const pubDate = new Date(alert.publishedAtMs).toLocaleDateString('pt-BR');

          return (
            <div
              key={alert.id}
              className="bg-[#0B0F17] border border-amber-500/30 rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Scale className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="font-black text-amber-300">{alert.normTitle}</span>
                  <span className="text-slate-500">•</span>
                  <span className="text-slate-400">Publicada em {pubDate}</span>
                </div>

                {alert.officialUrl && (
                  <a
                    href={alert.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-purple-300 hover:underline flex items-center gap-1"
                  >
                    <span>Texto Oficial (Senado)</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <p className="text-xs font-bold text-white leading-snug">
                {notif.urgentHeadlinePtBr}
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                {alert.changeSummaryPtBr}
              </p>

              {/* Comparativo Antes vs. Nova Regra */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {alert.previousRuleSummary && (
                  <div className="bg-red-500/10 border border-red-500/25 rounded-lg p-3 space-y-1">
                    <div className="font-black text-red-300 uppercase text-[10px]">
                      Como você estudou antes (Superado):
                    </div>
                    <p className="text-slate-300 line-through decoration-red-400/60">
                      {alert.previousRuleSummary}
                    </p>
                  </div>
                )}

                <div
                  className={`${
                    alert.previousRuleSummary ? '' : 'md:col-span-2'
                  } bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 space-y-1`}
                >
                  <div className="font-black text-emerald-300 uppercase text-[10px]">
                    Nova Regra Vigente no Banco RAG:
                  </div>
                  <p className="text-slate-100 font-medium">{alert.newRuleSummary}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onDismissAlert(alert.id)}
                  className="px-3 py-1.5 rounded-xl bg-[#161F30] border border-[#24324D] hover:border-slate-500 text-xs font-bold text-slate-300 flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Já Atualizei / Dispensar</span>
                </button>

                <button
                  type="button"
                  disabled={isGeneratingQuiz}
                  onClick={() =>
                    onRetrainUpdatedSubject(notif.matchedSubjectId, alert.id)
                  }
                  className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Treinar Nova Redação Agora (+6)</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
