import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { AdaptiveReviewCard, ReviewCardCategory } from '../engine/spacedReviewCards.ts';

export interface SpacedReviewDeckProps {
  cards: AdaptiveReviewCard[];
  boardName: string;
  isGenerating: boolean;
  onTriggerSurgicalReview: (subjectId: string) => void;
  onStartQuickFlashcardSession?: () => void;
}

const CATEGORY_STYLES: Record<
  ReviewCardCategory,
  { pill: string; border: string }
> = {
  error_recovery: {
    pill: 'bg-red-500/15 text-red-300 border-red-500/40',
    border: 'border-red-500/35',
  },
  fragile_hit: {
    pill: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    border: 'border-amber-500/35',
  },
  strategic_blank: {
    pill: 'bg-slate-500/20 text-slate-200 border-slate-400/40',
    border: 'border-slate-500/40',
  },
  ebbinghaus_decay: {
    pill: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
    border: 'border-purple-500/35',
  },
};

export const SpacedReviewDeck: React.FC<SpacedReviewDeckProps> = ({
  cards,
  boardName,
  isGenerating,
  onTriggerSurgicalReview,
  onStartQuickFlashcardSession,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);

  if (cards.length === 0) {
    return null;
  }

  const safeIndex = Math.min(activeIndex, cards.length - 1);
  const card = cards[safeIndex];
  const style = CATEGORY_STYLES[card.category];

  return (
    <section
      className={`bg-[#161F30] border ${style.border} rounded-2xl p-5 shadow-xl space-y-4`}
    >
      {/* CABEÇALHO DO DECK SRS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white">
              Fila Inteligente de Revisão Espaçada (SRS) & Diagnóstico Pós-Prova
            </h2>
            <p className="text-[11px] text-slate-400">
              Detecta erros, acertos frágeis por hesitação/chute, omissões em branco e queda na Curva de Ebbinghaus
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onStartQuickFlashcardSession && (
            <button
              type="button"
              onClick={onStartQuickFlashcardSession}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-black flex items-center gap-1 cursor-pointer transition-all"
            >
              <Zap className="w-3.5 h-3.5 fill-amber-400" />
              <span>Revisão Rápida ({cards.length})</span>
            </button>
          )}
          <span className="text-xs font-mono text-slate-300">
            Card <strong>{safeIndex + 1}</strong> / {cards.length}
          </span>
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            className="p-1.5 rounded-lg bg-[#0B0F17] border border-[#24324D] disabled:opacity-35 text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={safeIndex >= cards.length - 1}
            onClick={() => setActiveIndex((i) => Math.min(cards.length - 1, i + 1))}
            className="p-1.5 rounded-lg bg-[#0B0F17] border border-[#24324D] disabled:opacity-35 text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* DIAGNÓSTICO MATEMÁTICO EXPLICÁVEL */}
      <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase border ${style.pill}`}
            >
              {card.badgeLabel}
            </span>
            <span className="text-xs font-bold text-white">{card.subjectName}</span>
            <span className="text-xs text-slate-400">• {card.topic}</span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>
              Retenção: <strong>{card.retentionPercent}%</strong>
            </span>
          </div>
        </div>

        {/* Frase diagnóstica psicométrica */}
        <div className="text-xs font-semibold text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{card.explainableMathHeadline}</span>
        </div>

        {/* Enunciado + Gabarito */}
        <div className="space-y-1.5 text-xs">
          <p className="text-slate-300 leading-relaxed line-clamp-3">
            <strong className="text-slate-400">Item auditado: </strong>
            {card.questionSnippet}
          </p>
          <p className="text-emerald-300 font-bold">
            Gabarito Oficial: <span className="font-normal text-emerald-200">{card.correctAnswerText}</span>
          </p>
        </div>

        {/* Reforço + Radar de Pegadinha */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 text-xs">
          <div className="bg-[#161F30] border border-[#24324D] rounded-lg p-2.5 flex items-start gap-2">
            <BookOpen className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-slate-200 leading-snug">
              <strong className="text-emerald-300">Fundamento: </strong>
              {card.successReinforcement}
            </div>
          </div>

          <div className="bg-[#161F30] border border-[#24324D] rounded-lg p-2.5 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-slate-200 leading-snug">
              <strong className="text-amber-300">Pegadinha ({boardName}): </strong>
              {card.trapExplanation}
            </div>
          </div>
        </div>

        {/* Tags de Conceito e Botão de Ataque Cirúrgico */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {card.keywords.map((kw, idx) => (
              <span
                key={`${kw}-${idx}`}
                className="px-2 py-0.5 rounded bg-slate-800 text-[11px] text-slate-300 font-medium"
              >
                #{kw}
              </span>
            ))}
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={() => onTriggerSurgicalReview(card.subjectId)}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Disparar Bateria de Reforço (+6)</span>
          </button>
        </div>
      </div>
    </section>
  );
};
