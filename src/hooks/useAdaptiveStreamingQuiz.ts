import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry, QuestionItem } from '../types/telemetry.ts';
import type { CollectiveCalibrationMap } from '../engine/collectiveCalibrator.ts';
import {
  type PlannedBatchSlot,
  evaluateCognitiveProfileAndPlanBatch,
} from '../engine/decisionEngine.ts';
import { requestAdaptiveQuestionBatch } from '../services/aiStreamingOrchestrator.ts';
import { getCloudAuthSession } from '../services/cloudSyncService.ts';
import { StorageAdapter } from '../storage/storageAdapter.ts';

const FIRST_OPEN_BATCH_SIZE = 4; // Lote inicial ultrarrápido para abrir a prova em poucos segundos
const AGILE_BATCH_SIZE = 6;
const PREFETCH_REMAINING_THRESHOLD = 5;

export interface StartStreamingSessionParams {
  apiKey: string;
  blueprint: ExamBlueprint;
  attemptsHistory: AttemptTelemetry[];
  questionHistory: QuestionItem[];
  totalTargetCount: number;
  forcedSubjectId?: string; // Opcional: foco cirúrgico em uma única disciplina mantendo o S_k dela
  calibrationMap?: CollectiveCalibrationMap;
  onQuestionsPersisted?: (newQuestions: QuestionItem[]) => void;
}

/**
 * Gerenciador de Streaming Assíncrono por Lotes (Módulo 3):
 * - Abre a prova imediatamente com no máximo 6 questões iniciais.
 * - Monitora o índice atual do aluno e pré-carrega os próximos lotes em 2º plano
 *   quando restam <= 6 questões carregadas, protegido por trava síncrona (fetchingBatchRef).
 */
export function useAdaptiveStreamingQuiz() {
  const [quizQuestions, setQuizQuestions] = useState<QuestionItem[]>([]);
  const [targetTotalQuestions, setTargetTotalQuestions] = useState<number>(AGILE_BATCH_SIZE);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);

  const [isGeneratingFirstBatch, setIsGeneratingFirstBatch] = useState<boolean>(false);
  const [isFetchingBackground, setIsFetchingBackground] = useState<boolean>(false);
  const [generationStatus, setGenerationStatus] = useState<string>('');
  const [activeModelUsed, setActiveModelUsed] = useState<string>('');
  const [apiError, setApiError] = useState<string>('');
  const [isSessionRunning, setIsSessionRunning] = useState<boolean>(false);

  // Trava síncrona imune a múltiplos ciclos de render do React
  const fetchingBatchRef = useRef<boolean>(false);

  // Contexto congelado da sessão ativa para alimentar lotes subsequentes em 2º plano
  const sessionContextRef = useRef<{
    apiKey: string;
    blueprint: ExamBlueprint | null;
    attemptsHistory: AttemptTelemetry[];
    forcedSubjectId?: string;
    calibrationMap?: CollectiveCalibrationMap;
    onQuestionsPersisted?: (q: QuestionItem[]) => void;
  }>({
    apiKey: '',
    blueprint: null,
    attemptsHistory: [],
  });

  const buildPlannedSlots = useCallback(
    (
      blueprint: ExamBlueprint,
      attemptsHistory: AttemptTelemetry[],
      batchCount: number,
      forcedSubjectId?: string,
      calibrationMap?: CollectiveCalibrationMap
    ): PlannedBatchSlot[] => {
      const report = evaluateCognitiveProfileAndPlanBatch(
        blueprint,
        attemptsHistory,
        batchCount,
        Date.now(),
        calibrationMap
      );

      if (!forcedSubjectId) {
        return report.nextBatchPlan;
      }

      // Modo Cirúrgico em 1 Disciplina: usa exatamente o estado cognitivo S_k calculado para ela
      const state = report.subjectStates.find((s) => s.subjectId === forcedSubjectId);
      const subjSchema = blueprint.subjects.find((s) => s.id === forcedSubjectId);
      if (!state || !subjSchema) {
        return report.nextBatchPlan;
      }

      // Distribui os tópicos do edital daquela disciplina no lote
      const topics = subjSchema.syllabusTopics;
      const chosenTopic = topics[Math.floor(Math.random() * topics.length)] || subjSchema.name;
      const recentFailedKw = attemptsHistory
        .filter((a) => a.blueprintId === blueprint.id && a.subjectId === forcedSubjectId && a.isCorrect !== true)
        .flatMap((a) => a.keywords || [])
        .slice(0, 5);

      return [
        {
          subjectId: state.subjectId,
          subjectName: state.subjectName,
          topic: chosenTopic,
          questionCount: batchCount,
          targetDifficultyB: state.targetDifficultyB,
          recommendedLevel: state.recommendedLevel,
          pedagogicalDirective: state.pedagogicalDirective,
          priorityOmega: state.priorityOmega,
          weakKeywordsToTarget: Array.from(new Set(recentFailedKw)),
        },
      ];
    },
    []
  );

  const startAdaptiveStreamingSession = useCallback(
    async ({
      apiKey,
      blueprint,
      attemptsHistory,
      questionHistory,
      totalTargetCount,
      forcedSubjectId,
      calibrationMap,
      onQuestionsPersisted,
    }: StartStreamingSessionParams): Promise<boolean> => {
      setApiError('');
      const firstBatchCount = Math.min(totalTargetCount, FIRST_OPEN_BATCH_SIZE);

      sessionContextRef.current = {
        apiKey,
        blueprint,
        attemptsHistory,
        forcedSubjectId,
        calibrationMap,
        onQuestionsPersisted,
      };

      fetchingBatchRef.current = true;
      setIsGeneratingFirstBatch(true);
      setTargetTotalQuestions(totalTargetCount);
      setCurrentQuestionIndex(0);
      setGenerationStatus(
        totalTargetCount > FIRST_OPEN_BATCH_SIZE
          ? `Sintetizando lote inicial ágil (${firstBatchCount} de ${totalTargetCount} questões) via gemini-3.8-flash...`
          : `Sintetizando ${firstBatchCount} questões adaptativas via gemini-3.8-flash...`
      );

      try {
        const plannedSlots = buildPlannedSlots(
          blueprint,
          attemptsHistory,
          firstBatchCount,
          forcedSubjectId,
          calibrationMap
        );

        const result = await requestAdaptiveQuestionBatch({
          apiKey,
          blueprint,
          plannedSlots,
          antiRepetitionPool: questionHistory,
        });

        StorageAdapter.appendQuestionsToHistory(result.questions);
        onQuestionsPersisted?.(result.questions);

        setQuizQuestions(result.questions);
        setActiveModelUsed(result.modelUsed);
        setIsSessionRunning(true);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setApiError(`Falha na geração via Gemini: ${msg}`);
        return false;
      } finally {
        fetchingBatchRef.current = false;
        setIsGeneratingFirstBatch(false);
        setGenerationStatus('');
      }
    },
    [buildPlannedSlots]
  );

  // Gatilho invisível de pré-carregamento em segundo plano
  useEffect(() => {
    if (!isSessionRunning || fetchingBatchRef.current) return;

    const ctx = sessionContextRef.current;
    const hasAuth = Boolean(ctx.apiKey.trim() || getCloudAuthSession()?.accessToken);
    if (!ctx.blueprint || !hasAuth) return;

    const remainingLoaded = quizQuestions.length - (currentQuestionIndex + 1);
    const stillMissingTotal = targetTotalQuestions - quizQuestions.length;

    if (remainingLoaded <= PREFETCH_REMAINING_THRESHOLD && stillMissingTotal > 0) {
      const nextBatchCount = Math.min(stillMissingTotal, AGILE_BATCH_SIZE);
      fetchingBatchRef.current = true;
      setIsFetchingBackground(true);

      const currentSnapshot = StorageAdapter.loadSnapshot();
      const combinedAntiRepetition = [
        ...quizQuestions,
        ...currentSnapshot.questionHistory,
      ];

      const nextSlots = buildPlannedSlots(
        ctx.blueprint,
        ctx.attemptsHistory,
        nextBatchCount,
        ctx.forcedSubjectId,
        ctx.calibrationMap
      );

      requestAdaptiveQuestionBatch({
        apiKey: ctx.apiKey,
        blueprint: ctx.blueprint,
        plannedSlots: nextSlots,
        antiRepetitionPool: combinedAntiRepetition,
      })
        .then((res) => {
          StorageAdapter.appendQuestionsToHistory(res.questions);
          ctx.onQuestionsPersisted?.(res.questions);
          setActiveModelUsed(res.modelUsed);
          setQuizQuestions((prev) => [...prev, ...res.questions]);
        })
        .catch((err) => {
          console.warn('Falha silenciosa no pré-carregamento de lote em 2º plano:', err);
        })
        .finally(() => {
          fetchingBatchRef.current = false;
          setIsFetchingBackground(false);
        });
    }
  }, [
    currentQuestionIndex,
    isSessionRunning,
    quizQuestions,
    targetTotalQuestions,
    buildPlannedSlots,
  ]);

  const startManualQuestionsSession = useCallback((manualQuestions: QuestionItem[]) => {
    fetchingBatchRef.current = false;
    setIsFetchingBackground(false);
    setApiError('');
    setQuizQuestions(manualQuestions);
    setTargetTotalQuestions(manualQuestions.length);
    setCurrentQuestionIndex(0);
    setIsSessionRunning(true);
  }, []);

  const stopSession = useCallback(() => {
    fetchingBatchRef.current = false;
    setIsFetchingBackground(false);
    setIsSessionRunning(false);
  }, []);

  return {
    quizQuestions,
    targetTotalQuestions,
    isGeneratingFirstBatch,
    isFetchingBackground,
    generationStatus,
    activeModelUsed,
    apiError,
    setApiError,
    setCurrentQuestionIndex,
    startAdaptiveStreamingSession,
    startManualQuestionsSession,
    stopSession,
  };
}
