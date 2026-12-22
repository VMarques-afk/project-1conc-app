import { useCallback, useEffect, useRef } from 'react';
import { type ExamBlueprint, getGuessingParameterC } from '../types/examBlueprint.ts';
import type { AttemptTelemetry, QuestionItem } from '../types/telemetry.ts';

interface InternalQuestionMetrics {
  accumulatedMs: number;
  optionSwitches: number;
}

export interface TelemetryHookParams {
  activeQuestionId: string | null;
  isSessionActive: boolean; // true apenas enquanto a tela de prova está aberta
  isTimerPaused: boolean; // congela medição quando o aluno pausa o simulado
  isQuestionConfirmed: boolean; // congela medição no Modo Estudo após revelar o gabarito (ler explicação não infla t_i!)
}

/**
 * Coletor Invisível de Telemetria Cognitiva (Módulo 4 -> Módulo 2):
 * - Opera 100% via useRef para ZERO re-renders por segundo e ZERO ansiedade visual na tela.
 * - Acumula tempo real mesmo se o candidato navegar (ir e voltar) entre questões na Matriz.
 * - Pausa automaticamente se o aluno trocar de aba (visibilitychange), pausar a prova ou já tiver confirmado o gabarito.
 * - Contabiliza trocas de opção (m_i) distinguindo a 1ª escolha legítima de indecisões/desmarcações.
 */
export function useQuestionTelemetry({
  activeQuestionId,
  isSessionActive,
  isTimerPaused,
  isQuestionConfirmed,
}: TelemetryHookParams) {
  const metricsMapRef = useRef<Map<string, InternalQuestionMetrics>>(new Map());
  const activeTimingQuestionIdRef = useRef<string | null>(null);
  const activeSegmentStartMsRef = useRef<number | null>(null);

  const ensureEntry = useCallback((questionId: string): InternalQuestionMetrics => {
    let entry = metricsMapRef.current.get(questionId);
    if (!entry) {
      entry = { accumulatedMs: 0, optionSwitches: 0 };
      metricsMapRef.current.set(questionId, entry);
    }
    return entry;
  }, []);

  // Descarrega o delta de milissegundos da questão atualmente aberta no acumulador
  const flushActiveTimer = useCallback(() => {
    const qId = activeTimingQuestionIdRef.current;
    const startedAt = activeSegmentStartMsRef.current;
    if (qId && startedAt !== null) {
      const elapsed = Math.max(0, performance.now() - startedAt);
      const entry = ensureEntry(qId);
      entry.accumulatedMs += elapsed;
    }
    activeSegmentStartMsRef.current = null;
  }, [ensureEntry]);

  // Gerencia transições de questão ativa, pausa e confirmação no Modo Estudo
  useEffect(() => {
    flushActiveTimer();

    const shouldMeasure =
      isSessionActive &&
      Boolean(activeQuestionId) &&
      !isTimerPaused &&
      !isQuestionConfirmed &&
      (typeof document === 'undefined' || document.visibilityState === 'visible');

    if (shouldMeasure && activeQuestionId) {
      activeTimingQuestionIdRef.current = activeQuestionId;
      activeSegmentStartMsRef.current = performance.now();
    } else {
      activeTimingQuestionIdRef.current = null;
      activeSegmentStartMsRef.current = null;
    }

    return () => {
      flushActiveTimer();
    };
  }, [activeQuestionId, isSessionActive, isTimerPaused, isQuestionConfirmed, flushActiveTimer]);

  // Congela o cronômetro invisível caso o candidato minimize o navegador ou troque de aba
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveTimer();
      } else if (
        isSessionActive &&
        activeQuestionId &&
        !isTimerPaused &&
        !isQuestionConfirmed
      ) {
        activeTimingQuestionIdRef.current = activeQuestionId;
        activeSegmentStartMsRef.current = performance.now();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [activeQuestionId, isSessionActive, isTimerPaused, isQuestionConfirmed, flushActiveTimer]);

  /**
   * Registra interação nas alternativas para apurar m_i (optionSwitches):
   * - Primeira marcação em questão em branco (prev=[], next=['C']): 0 trocas.
   * - Mudança de alternativa (prev=['C'], next=['E']) ou desmarcar p/ branco (prev=['C'], next=[]): +1 troca.
   * - Em questões de múltipla resposta (ex.: Escolha 2), marcar até o limite exigido não conta como hesitação;
   *   desmarcar ou substituir uma já escolhida soma +1 troca.
   */
  const recordOptionInteraction = useCallback(
    (
      question: QuestionItem,
      previousSelectedIds: string[],
      nextSelectedIds: string[]
    ) => {
      const entry = ensureEntry(question.id);
      const requiredCount = Math.max(1, question.correctOptionIds.length);

      if (previousSelectedIds.length === 0 && nextSelectedIds.length > 0) {
        // Primeira escolha do aluno na questão: não é hesitação
        return;
      }

      const sameSelection =
        previousSelectedIds.length === nextSelectedIds.length &&
        previousSelectedIds.every((id) => nextSelectedIds.includes(id));
      if (sameSelection) return;

      // Se é questão de múltipla escolha (requiredCount > 1) e o aluno apenas adicionou a 2ª opção exigida
      const isAddingWithinMultiLimit =
        requiredCount > 1 &&
        nextSelectedIds.length > previousSelectedIds.length &&
        nextSelectedIds.length <= requiredCount &&
        previousSelectedIds.every((id) => nextSelectedIds.includes(id));

      if (!isAddingWithinMultiLimit) {
        entry.optionSwitches += 1;
      }
    },
    [ensureEntry]
  );

  const resetSessionTelemetry = useCallback(() => {
    activeTimingQuestionIdRef.current = null;
    activeSegmentStartMsRef.current = null;
    metricsMapRef.current.clear();
  }, []);

  /**
   * Consolida toda a bateria finalizada em objetos AttemptTelemetry prontos para o decisionEngine.ts
   */
  const finalizeBatchTelemetry = useCallback(
    (
      questions: QuestionItem[],
      blueprint: ExamBlueprint,
      answersByQuestionId: Record<string, string[]>
    ): AttemptTelemetry[] => {
      flushActiveTimer();
      const guessingC = getGuessingParameterC(blueprint.questionFormat);
      const nowEpoch = Date.now();

      return questions.map((q) => {
        const metrics = metricsMapRef.current.get(q.id);
        const selected = (answersByQuestionId[q.id] || []).slice().sort();
        const correct = q.correctOptionIds.slice().sort();

        let isCorrect: boolean | null = null;
        if (selected.length > 0) {
          isCorrect =
            selected.length === correct.length &&
            selected.every((val, idx) => val === correct[idx]);
        }

        const rawSeconds = (metrics?.accumulatedMs || 0) / 1000;
        const timeSpentSeconds = Number(Math.max(0.5, rawSeconds).toFixed(2));

        return {
          questionId: q.id,
          blueprintId: blueprint.id,
          subjectId: q.subjectId,
          topic: q.topic,
          keywords: q.keywords,
          difficultyB: q.difficultyB,
          discriminationA: q.discriminationA,
          guessingC,
          wordCount: q.wordCount,
          timeSpentSeconds,
          optionSwitches: metrics?.optionSwitches || 0,
          selectedOptionIds: selected,
          isCorrect,
          timestamp: nowEpoch,
        };
      });
    },
    [flushActiveTimer]
  );

  return {
    recordOptionInteraction,
    resetSessionTelemetry,
    finalizeBatchTelemetry,
  };
}
