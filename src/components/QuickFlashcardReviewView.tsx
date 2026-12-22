import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import { type ExamBlueprint, getGuessingParameterC } from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';
import type { AdaptiveReviewCard, ReviewCardCategory } from '../engine/spacedReviewCards.ts';
import { computeExpectedTimeSeconds } from '../engine/behavioralAndMemory.ts';

export type FlashcardRating = 'forgot' | 'hard' | 'mastered';

export interface QuickFlashcardReviewViewProps {
  blueprint: ExamBlueprint;
  cards: AdaptiveReviewCard[];
  onCompleteReview: (telemetryUpdates: AttemptTelemetry[]) => void;
  onExit: () => void;
}

const CATEGORY_BADGE_STYLES: Record<ReviewCardCategory, string> = {
  error_recovery: 'bg-red-500/15 text-red-300 border-red-500/40',
  fragile_hit: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  strategic_blank: 'bg-slate-500/20 text-slate-200 border-slate-400/40',
  ebbinghaus_decay: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
};

function buildTelemetryFromFlashcardRating(
  blueprint: ExamBlueprint,
  card: AdaptiveReviewCard,
  rating: FlashcardRating,
  elapsedSeconds: number
): AttemptTelemetry {
  const guessingC = getGuessingParameterC(blueprint.questionFormat);
  const wordCount = Math.max(
    18,
    card.questionSnippet.trim().split(/\s+/).length +
      card.correctAnswerText.trim().split(/\s+/).length
  );
  const expectedTime = computeExpectedTimeSeconds(0.25, wordCount);
  const now = Date.now();

  if (rating === 'forgot') {
    return {
      questionId: `fc-${card.id}-${now}`,
      blueprintId: blueprint.id,
      subjectId: card.subjectId,
      topic: card.topic,
      keywords: card.keywords,
      difficultyB: 0.15,
      discriminationA: 1.25,
      guessingC,
      wordCount,
      timeSpentSeconds: Number(Math.max(elapsedSeconds, expectedTime * 1.1).toFixed(2)),
      optionSwitches: 2,
      selectedOptionIds: ['SRS_FORGOT'],
      isCorrect: false,
      timestamp: now,
    };
  }

  if (rating === 'hard') {
    return {
      questionId: `fc-${card.id}-${now}`,
      blueprintId: blueprint.id,
      subjectId: card.subjectId,
      topic: card.topic,
      keywords: card.keywords,
      difficultyB: 0.25,
      discriminationA: 1.25,
      guessingC,
      wordCount,
      // Mantém sinal de esforço moderado/revisão curta na curva de Ebbinghaus
      timeSpentSeconds: Number(Math.max(elapsedSeconds, expectedTime * 1.35).toFixed(2)),
      optionSwitches: 1,
      selectedOptionIds: ['SRS_HARD'],
      isCorrect: true,
      timestamp: now,
    };
  }

  // 'mastered': acerto sólido e fluido -> estica a estabilidade de memória M_k em 1.38x
  return {
    questionId: `fc-${card.id}-${now}`,
    blueprintId: blueprint.id,
    subjectId: card.subjectId,
    topic: card.topic,
    keywords: card.keywords,
    difficultyB: 0.45,
    discriminationA: 1.3,
    guessingC,
    wordCount,
    timeSpentSeconds: Number(Math.min(Math.max(3, elapsedSeconds), expectedTime * 0.85).toFixed(2)),
    optionSwitches: 0,
    selectedOptionIds: ['SRS_MASTERED'],
    isCorrect: true,
    timestamp: now,
  };
}

/**
 * Sessão Dedicada de Revisão Rápida (Flashcards SRS Zero-Latência):
 * - Funciona 100% offline/instantaneamente usando os cards priorizados pelo motor S_k.
 * - Atalhos de teclado: Espaço (virar card), 1 (Esqueci), 2 (Esforço), 3 (Dominei).
 * - Retroalimenta diretamente a Curva de Ebbinghaus R_k(t) e o ranking Omega_k.
 */
export const QuickFlashcardReviewView: React.FC<QuickFlashcardReviewViewProps> = ({
  blueprint,
  cards,
  onCompleteReview,
  onExit,
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionUpdates, setSessionUpdates] = useState<AttemptTelemetry[]>([]);
  const [stats, setStats] = useState({ forgot: 0, hard: 0, mastered: 0 });
  const [isFinished, setIsFinished] = useState(false);

  const cardShownAtRef = useRef<number>(performance.now());
  const sessionStartRef = useRef<number>(performance.now());

  const currentCard = cards[currentIdx];

  const handleRate = useCallback(
    (rating: FlashcardRating) => {
      if (!currentCard || isFinished) return;

      const elapsedSec = Math.max(1, (performance.now() - cardShownAtRef.current) / 1000);
      const telemetryItem = buildTelemetryFromFlashcardRating(
        blueprint,
        currentCard,
        rating,
        elapsedSec
      );

      const nextUpdates = [...sessionUpdates, telemetryItem];
      setSessionUpdates(nextUpdates);
      setStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));

      if (currentIdx + 1 >= cards.length) {
        onCompleteReview(nextUpdates);
        setIsFinished(true);
      } else {
        setCurrentIdx((i) => i + 1);
        setIsFlipped(false);
        cardShownAtRef.current = performance.now();
      }
    },
    [blueprint, currentCard, currentIdx, cards.length, isFinished, onCompleteReview, sessionUpdates]
  );

  // Atalhos rápidos de teclado para revisão fluida sem tirar a mão do teclado
  useEffect(() => {
    if (isFinished || cards.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space' && !isFlipped) {
        e.preventDefault();
        setIsFlipped(true);
      } else if (isFlipped && e.key === '1') {
        handleRate('forgot');
      } else if (isFlipped && e.key === '2') {
        handleRate('hard');
      } else if (isFlipped && e.key === '3') {
        handleRate('mastered');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFlipped, isFinished, cards.length, handleRate]);

  if (cards.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
        <h2 className="text-lg font-black text-white">Fila de Revisão Rápida em Dia!</h2>
        <p className="text-xs text-slate-400">
          Nenhum card crítico de erro, hesitação ou decaimento de Ebbinghaus (&lt;75%) pendente para {blueprint.title}.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="px-5 py-2.5 rounded-xl bg-amber-500 text-[#0B0F17] text-xs font-black cursor-pointer"
        >
          Voltar ao Painel
        </button>
      </div>
    );
  }

  if (isFinished) {
    const totalSec = Math.max(1, Math.round((performance.now() - sessionStartRef.current) / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;

    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-6">
        <div className="bg-[#161F30] border border-emerald-500/40 rounded-2xl p-6 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
            <Sparkles className="w-7 h-7 text-emerald-400" />
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-black text-white">Revisão Rápida Concluída!</h1>
            <p className="text-xs text-slate-300">
              {cards.length} flashcard(s) processado(s) em{' '}
              <strong className="font-mono text-white">
                {min > 0 ? `${min}m ${sec}s` : `${sec}s`}
              </strong>{' '}
              — Curva de Ebbinghaus R(t) e ranking &Omega;_k atualizados!
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="bg-[#0B0F17] border border-red-500/30 rounded-xl p-3">
              <div className="text-2xl font-black text-red-400">{stats.forgot}</div>
              <div className="text-slate-400 mt-0.5">Rever Logo</div>
            </div>
            <div className="bg-[#0B0F17] border border-amber-500/30 rounded-xl p-3">
              <div className="text-2xl font-black text-amber-300">{stats.hard}</div>
              <div className="text-slate-400 mt-0.5">Com Esforço</div>
            </div>
            <div className="bg-[#0B0F17] border border-emerald-500/30 rounded-xl p-3">
              <div className="text-2xl font-black text-emerald-400">{stats.mastered}</div>
              <div className="text-slate-400 mt-0.5">Dominei!</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F17] text-xs font-black cursor-pointer"
          >
            Voltar ao Painel Cognitivo Atualizado
          </button>
        </div>
      </div>
    );
  }

  const progressPct = ((currentIdx + (isFlipped ? 0.5 : 0)) / cards.length) * 100;
  const badgeStyle = CATEGORY_BADGE_STYLES[currentCard.category];

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      {/* CABEÇALHO DA SESSÃO */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[#161F30] border border-[#24324D] rounded-2xl p-4 shadow-xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (sessionUpdates.length > 0) {
                onCompleteReview(sessionUpdates);
              }
              onExit();
            }}
            className="p-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-slate-300 hover:text-white cursor-pointer"
            title="Salvar progresso atual e voltar"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-white flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span>Revisão Rápida (Flashcards SRS)</span>
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                {blueprint.board}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Instantâneo • Sem latência • Atalhos: [Espaço] virar • [1] [2] [3] avaliar
            </p>
          </div>
        </div>

        <div className="text-xs font-mono font-bold text-slate-200 bg-[#0B0F17] border border-[#24324D] px-3 py-1.5 rounded-xl">
          Card <strong className="text-amber-400">{currentIdx + 1}</strong> / {cards.length}
        </div>
      </header>

      {/* BARRA DE PROGRESSO */}
      <div className="w-full h-2 rounded-full bg-[#161F30] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* CARTÃO PRINCIPAL (FRENTE / VERSO) */}
      <main className="bg-[#161F30] border border-[#24324D] rounded-2xl p-6 shadow-2xl space-y-5 min-h-[340px] flex flex-col justify-between">
        <div className="space-y-4">
          {/* Metadados do Card */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#24324D]">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase border ${badgeStyle}`}
              >
                {currentCard.badgeLabel}
              </span>
              <span className="text-xs font-bold text-white">{currentCard.subjectName}</span>
            </div>

            <span className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Retenção: <strong>{currentCard.retentionPercent}%</strong>
            </span>
          </div>

          <div className="text-xs font-semibold text-amber-300/90">
            Tópico: {currentCard.topic}
          </div>

          {/* Alerta Psicométrico da Frente */}
          <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{currentCard.explainableMathHeadline}</span>
          </div>

          {/* Enunciado / Pergunta */}
          <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Tente lembrar a regra / resposta correta antes de virar:
            </div>
            <p className="text-sm sm:text-base text-slate-100 leading-relaxed whitespace-pre-line">
              {currentCard.questionSnippet}
            </p>
          </div>

          {/* VERSO (REVELADO) */}
          {isFlipped && (
            <div className="space-y-3 pt-1">
              <div className="bg-emerald-500/10 border border-emerald-500/35 rounded-xl p-4 space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  Gabarito Oficial:
                </div>
                <p className="text-sm font-bold text-emerald-100 leading-snug">
                  {currentCard.correctAnswerText}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3 flex items-start gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-slate-200 leading-snug">
                    <strong className="text-emerald-300">Fundamento: </strong>
                    {currentCard.successReinforcement}
                  </div>
                </div>

                <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-slate-200 leading-snug">
                    <strong className="text-amber-300">Pegadinha ({blueprint.board}): </strong>
                    {currentCard.trapExplanation}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BOTÕES DE AÇÃO */}
        <div className="pt-3 border-t border-[#24324D]">
          {!isFlipped ? (
            <button
              type="button"
              onClick={() => setIsFlipped(true)}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F17] text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg shadow-amber-500/15"
            >
              <Eye className="w-4 h-4" />
              <span>Mostrar Gabarito e Fundamento (Espaço)</span>
            </button>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleRate('forgot')}
                className="py-3 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <RotateCcw className="w-4 h-4" />
                <span>[1] Esqueci — Rever Logo</span>
              </button>

              <button
                type="button"
                onClick={() => handleRate('hard')}
                className="py-3 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <Flame className="w-4 h-4" />
                <span>[2] Lembrei com Esforço</span>
              </button>

              <button
                type="button"
                onClick={() => handleRate('mastered')}
                className="py-3 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>[3] Dominei! (+Memória)</span>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
