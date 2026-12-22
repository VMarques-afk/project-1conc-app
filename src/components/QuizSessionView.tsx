import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid,
  MinusCircle,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry, QuestionItem } from '../types/telemetry.ts';
import { useQuestionTelemetry } from '../hooks/useQuestionTelemetry.ts';

export type SessionMode = 'study' | 'exam';

export interface QuizSessionViewProps {
  blueprint: ExamBlueprint;
  questions: QuestionItem[];
  targetTotalQuestions: number;
  isFetchingBackground?: boolean;
  mode: SessionMode;
  initialDurationSeconds?: number;
  onQuestionIndexChange?: (currentIndex: number) => void;
  onFinishSession: (
    attempts: AttemptTelemetry[],
    answersByQuestionId: Record<string, string[]>
  ) => void;
  onExitSession: () => void;
}

const LEVEL_BADGE_STYLES: Record<string, string> = {
  iniciante: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  intermediario: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  avancado: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  especialista: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
};

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const QuizSessionView: React.FC<QuizSessionViewProps> = ({
  blueprint,
  questions,
  targetTotalQuestions,
  isFetchingBackground = false,
  mode,
  initialDurationSeconds,
  onQuestionIndexChange,
  onFinishSession,
  onExitSession,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    onQuestionIndexChange?.(currentIndex);
  }, [currentIndex, onQuestionIndexChange]);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [confirmedMap, setConfirmedMap] = useState<Record<string, boolean>>({});
  const [flaggedMap, setFlaggedMap] = useState<Record<string, boolean>>({});
  const [showMatrixModal, setShowMatrixModal] = useState(false);
  const [isTimerPaused, setIsTimerPaused] = useState(false);

  const defaultSeconds =
    initialDurationSeconds ?? Math.max(targetTotalQuestions * 85, 300);
  const [timeLeft, setTimeLeft] = useState<number>(defaultSeconds);

  const currentQuestion: QuestionItem | undefined = questions[currentIndex];
  const isConfirmed = Boolean(currentQuestion && confirmedMap[currentQuestion.id]);

  // Sensor invisível de telemetria (Passo 3.1)
  const { recordOptionInteraction, finalizeBatchTelemetry } = useQuestionTelemetry({
    activeQuestionId: currentQuestion?.id ?? null,
    isSessionActive: true,
    isTimerPaused,
    isQuestionConfirmed: mode === 'study' && isConfirmed,
  });

  const finishHandlerRef = useRef<() => void>(() => {});

  const handleFinishQuiz = () => {
    const attempts = finalizeBatchTelemetry(questions, blueprint, answers);
    onFinishSession(attempts, answers);
  };

  finishHandlerRef.current = handleFinishQuiz;

  // Cronômetro global da prova (o tempo individual t_i fica invisível no useQuestionTelemetry)
  useEffect(() => {
    if (isTimerPaused || timeLeft <= 0) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          finishHandlerRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isTimerPaused, timeLeft]);

  if (!currentQuestion) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <p className="text-slate-400 text-sm">Nenhuma questão carregada nesta sessão.</p>
        <button
          onClick={onExitSession}
          className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold cursor-pointer"
        >
          Voltar ao Painel
        </button>
      </div>
    );
  }

  const selectedIds = answers[currentQuestion.id] || [];
  const requiredSelections = Math.max(1, currentQuestion.correctOptionIds.length);
  const isTrueFalseBoard = blueprint.questionFormat === 'true_false_penalty';
  const hasPenalty = blueprint.penaltyFactor > 0;
  const subjectObj = blueprint.subjects.find((s) => s.id === currentQuestion.subjectId);

  const handleOptionSelect = (optionId: string) => {
    if (mode === 'study' && isConfirmed) return;

    const prevSelected = answers[currentQuestion.id] || [];
    let nextSelected: string[];

    if (requiredSelections === 1) {
      // Clicar na opção já marcada em bancas com penalidade (ex.: Cebraspe) permite desmarcar para Branco
      if (prevSelected.includes(optionId) && hasPenalty) {
        nextSelected = [];
      } else {
        nextSelected = [optionId];
      }
    } else {
      if (prevSelected.includes(optionId)) {
        nextSelected = prevSelected.filter((id) => id !== optionId);
      } else if (prevSelected.length < requiredSelections) {
        nextSelected = [...prevSelected, optionId];
      } else {
        nextSelected = [...prevSelected.slice(1), optionId];
      }
    }

    recordOptionInteraction(currentQuestion, prevSelected, nextSelected);
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: nextSelected }));
  };

  const handleLeaveBlank = () => {
    if (mode === 'study' && isConfirmed) return;
    const prevSelected = answers[currentQuestion.id] || [];
    recordOptionInteraction(currentQuestion, prevSelected, []);
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: [] }));

    // No modo estudo, permite confirmar diretamente a decisão estratégica de deixar em branco
    if (mode === 'study') {
      setConfirmedMap((prev) => ({ ...prev, [currentQuestion.id]: true }));
    }
  };

  const handleConfirmStudyAnswer = () => {
    if (selectedIds.length === 0 && !hasPenalty) return;
    setConfirmedMap((prev) => ({ ...prev, [currentQuestion.id]: true }));
  };

  const isAnswerRight =
    selectedIds.length > 0 &&
    selectedIds.length === currentQuestion.correctOptionIds.length &&
    selectedIds.every((id) => currentQuestion.correctOptionIds.includes(id));

  const answeredCount = questions.filter((q) => (answers[q.id] || []).length > 0).length;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">
      {/* BARRA SUPERIOR DE EXECUÇÃO */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[#161F30] border border-[#24324D] rounded-2xl p-4 shadow-xl">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400">
              {blueprint.board}
            </span>
            <span className="text-slate-600">•</span>
            <span className="text-xs font-bold text-slate-300 truncate max-w-xs sm:max-w-md">
              {blueprint.title}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span>
              Questão <strong className="text-white">{currentIndex + 1}</strong> de{' '}
              <strong className="text-white">
                {Math.max(questions.length, targetTotalQuestions)}
              </strong>
            </span>
            {hasPenalty && (
              <span className="px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-300 font-bold">
                Penalidade -{blueprint.penaltyFactor} por erro
              </span>
            )}
            {isFetchingBackground && (
              <span className="flex items-center gap-1 text-purple-300 font-semibold">
                <Sparkles className="w-3 h-3 animate-spin" />
                Pré-carregando lote...
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Cronômetro Global */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0B0F17] border border-[#24324D]">
            <Clock
              className={`w-4 h-4 ${
                timeLeft < 120 ? 'text-red-400 animate-pulse' : 'text-amber-400'
              }`}
            />
            <span className="font-mono text-sm font-bold text-white">
              {formatClock(timeLeft)}
            </span>
            <button
              onClick={() => setIsTimerPaused((p) => !p)}
              title={isTimerPaused ? 'Retomar tempo' : 'Pausar tempo'}
              className="text-slate-400 hover:text-white cursor-pointer ml-1"
            >
              {isTimerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          </div>

          <button
            onClick={() => setShowMatrixModal(true)}
            className="px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] hover:border-amber-500/50 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Grid className="w-3.5 h-3.5 text-amber-400" />
            <span>
              Matriz ({answeredCount}/{questions.length})
            </span>
          </button>

          <button
            onClick={onExitSession}
            title="Encerrar e voltar"
            className="p-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-slate-400 hover:text-red-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* CARD PRINCIPAL DA QUESTÃO */}
      <main className="bg-[#161F30] border border-[#24324D] rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5">
        {/* Metadados da Disciplina e Nível */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#24324D]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-bold text-slate-200">
              {subjectObj?.name || currentQuestion.subjectId}
            </span>
            <span className="text-xs text-slate-400 truncate max-w-xs sm:max-w-md">
              {currentQuestion.topic}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${
                LEVEL_BADGE_STYLES[currentQuestion.level] || LEVEL_BADGE_STYLES.intermediario
              }`}
            >
              {currentQuestion.level}
            </span>

            <button
              onClick={() =>
                setFlaggedMap((prev) => ({
                  ...prev,
                  [currentQuestion.id]: !prev[currentQuestion.id],
                }))
              }
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${
                flaggedMap[currentQuestion.id]
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                  : 'bg-[#0B0F17] border-[#24324D] text-slate-400 hover:text-white'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Revisar</span>
            </button>
          </div>
        </div>

        {/* Enunciado / Assertiva */}
        <div className="space-y-2">
          {requiredSelections > 1 && (
            <p className="text-xs font-bold text-amber-400 uppercase tracking-wide">
              Selecione {requiredSelections} alternativas:
            </p>
          )}
          <p className="text-sm sm:text-base text-slate-100 leading-relaxed whitespace-pre-line">
            {currentQuestion.statement}
          </p>
        </div>

        {/* Alternativas (Layout Especial Cebraspe Certo/Errado vs Múltipla Escolha) */}
        <div
          className={
            isTrueFalseBoard
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1'
              : 'space-y-2.5 pt-1'
          }
        >
          {currentQuestion.options.map((opt, idx) => {
            const isSelected = selectedIds.includes(opt.id);
            const isRightOption = currentQuestion.correctOptionIds.includes(opt.id);
            const showStudyEvaluation = mode === 'study' && isConfirmed;

            let cardStyle =
              'bg-[#0B0F17] border-[#24324D] text-slate-200 hover:border-slate-500';

            if (showStudyEvaluation) {
              if (isRightOption) {
                cardStyle = 'bg-emerald-500/15 border-emerald-500/60 text-emerald-100';
              } else if (isSelected && !isRightOption) {
                cardStyle = 'bg-red-500/15 border-red-500/60 text-red-100';
              } else {
                cardStyle = 'bg-[#0B0F17]/60 border-[#24324D]/60 text-slate-400';
              }
            } else if (isSelected) {
              cardStyle = 'bg-amber-500/15 border-amber-500 text-white shadow-md shadow-amber-500/10';
            }

            const badgeLabel = isTrueFalseBoard
              ? opt.id.toUpperCase()
              : String.fromCharCode(65 + idx);

            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleOptionSelect(opt.id)}
                className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${cardStyle}`}
              >
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 border ${
                    showStudyEvaluation && isRightOption
                      ? 'bg-emerald-500 text-[#0B0F17] border-emerald-400'
                      : showStudyEvaluation && isSelected && !isRightOption
                        ? 'bg-red-500 text-white border-red-400'
                        : isSelected
                          ? 'bg-amber-500 text-[#0B0F17] border-amber-400'
                          : 'bg-[#161F30] text-slate-300 border-[#24324D]'
                  }`}
                >
                  {badgeLabel}
                </span>

                <div className="flex-1 space-y-1">
                  <div className="text-sm font-medium leading-snug">{opt.text}</div>

                  {/* Camada 2 do Feedback: Explicação específica do distrator */}
                  {showStudyEvaluation &&
                    !isRightOption &&
                    currentQuestion.feedback.distractorExplanations[opt.id] && (
                      <p className="text-xs text-red-300/90 pt-1 border-t border-red-500/20">
                        <strong>Por que está incorreta:</strong>{' '}
                        {currentQuestion.feedback.distractorExplanations[opt.id]}
                      </p>
                    )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Ações do Modo Estudo e Botão Estratégico "Deixar em Branco" para Bancas com Penalidade */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          {hasPenalty ? (
            <button
              type="button"
              disabled={mode === 'study' && isConfirmed}
              onClick={handleLeaveBlank}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 ${
                selectedIds.length === 0 && isConfirmed
                  ? 'bg-slate-700/50 border-slate-400 text-white'
                  : 'bg-[#0B0F17] border-[#24324D] text-slate-300 hover:border-slate-400'
              }`}
            >
              <MinusCircle className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {mode === 'study'
                  ? 'Deixar em Branco e Ver Gabarito (0 pts)'
                  : 'Limpar / Deixar em Branco'}
              </span>
            </button>
          ) : (
            <div />
          )}

          {mode === 'study' && !isConfirmed && (
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleConfirmStudyAnswer}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Check className="w-4 h-4" />
              <span>Confirmar Resposta</span>
            </button>
          )}
        </div>

        {/* FEEDBACK PEDAGÓGICO EM 3 CAMADAS (MODO ESTUDO) */}
        {mode === 'study' && isConfirmed && (
          <section className="mt-4 rounded-2xl border border-[#24324D] bg-[#0B0F17] p-4 space-y-3">
            <div className="flex items-center gap-2">
              {selectedIds.length === 0 ? (
                <>
                  <MinusCircle className="w-5 h-5 text-slate-300" />
                  <span className="text-xs font-black uppercase text-slate-200">
                    Deixada em Branco (Proteção contra Penalidade -{blueprint.penaltyFactor})
                  </span>
                </>
              ) : isAnswerRight ? (
                <>
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  <span className="text-xs font-black uppercase text-emerald-300">
                    Resposta Correta!
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="w-5 h-5 text-red-400" />
                  <span className="text-xs font-black uppercase text-red-300">
                    Resposta Incorreta
                    {hasPenalty ? ` (Penalidade de -${blueprint.penaltyFactor} pt na régua)` : ''}
                  </span>
                </>
              )}
            </div>

            {/* Camada 1: Fundamentação do Gabarito */}
            <div className="text-xs text-slate-200 leading-relaxed flex items-start gap-2">
              <BookOpen className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-emerald-300">Fundamentação do Gabarito: </strong>
                {currentQuestion.feedback.successReinforcement}
              </div>
            </div>

            {/* Camada 3: Pegadinha Clássica da Banca */}
            {currentQuestion.feedback.trapExplanation && (
              <div className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-amber-300">Radar de Pegadinha ({blueprint.board}): </strong>
                  {currentQuestion.feedback.trapExplanation}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* RODAPÉ DE NAVEGAÇÃO */}
      <footer className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          className="px-4 py-2.5 rounded-xl bg-[#161F30] border border-[#24324D] disabled:opacity-40 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Anterior</span>
        </button>

        {currentIndex < questions.length - 1 ? (
          <button
            type="button"
            onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <span>Próxima Questão</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={isFetchingBackground}
            onClick={handleFinishQuiz}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isFetchingBackground ? 'Aguardando próximo lote...' : 'Finalizar Bateria e Diagnosticar'}
            </span>
          </button>
        )}
      </footer>

      {/* MODAL DA MATRIZ DE NAVEGAÇÃO */}
      {showMatrixModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#161F30] border border-[#24324D] rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Grid className="w-4 h-4 text-amber-400" />
                <span>Matriz de Questões</span>
              </h3>
              <button
                onClick={() => setShowMatrixModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-6 gap-2 max-h-64 overflow-y-auto pr-1">
              {questions.map((q, idx) => {
                const answered = (answers[q.id] || []).length > 0;
                const flagged = flaggedMap[q.id];
                const active = idx === currentIndex;

                return (
                  <button
                    key={q.id}
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowMatrixModal(false);
                    }}
                    className={`h-10 rounded-xl text-xs font-black border relative cursor-pointer transition-all ${
                      active
                        ? 'ring-2 ring-amber-400 bg-amber-500/20 border-amber-400 text-white'
                        : answered
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                          : 'bg-[#0B0F17] border-[#24324D] text-slate-400'
                    }`}
                  >
                    {idx + 1}
                    {flagged && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {hasPenalty && (
              <div className="text-[11px] text-slate-400 flex items-center gap-2 bg-[#0B0F17] p-2.5 rounded-xl border border-[#24324D]">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Banca <strong>{blueprint.board}</strong>: itens não marcados permanecem em branco
                  (0 pontos, sem penalidade).
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setShowMatrixModal(false)}
                className="px-3.5 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-bold text-slate-300 cursor-pointer"
              >
                Continuar Prova
              </button>
              <button
                onClick={() => {
                  setShowMatrixModal(false);
                  handleFinishQuiz();
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-[#0B0F17] text-xs font-black cursor-pointer"
              >
                Entregar Agora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
