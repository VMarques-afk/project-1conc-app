import type { ExamBlueprint, ExamSubject } from '../types/examBlueprint.ts';
import type { AttemptTelemetry, KnowledgeLevel } from '../types/telemetry.ts';
import {
  PRIOR_SIGMA_0,
  difficultyBToLevel,
  estimateSubjectProficiency,
} from './irtEstimator.ts';
import {
  type BehavioralQuadrant,
  evaluateSubjectBehaviorAndMemory,
} from './behavioralAndMemory.ts';
import {
  type CollectiveCalibrationMap,
  applyCollectiveCalibrationToAttempt,
  buildTopicCalibrationKey,
} from './collectiveCalibrator.ts';

export interface PriorityWeights {
  w1Syllabus: number; // Peso oficial da matéria no edital P_edital(k)
  w2ProficiencyGap: number; // Lacuna de proficiência (1 - norm(theta_k))
  w3ErrorRecurrence: number; // Recorrência recente de erros/brancos rho_k
  w4ForgettingCurve: number; // Esquecimento temporal (1 - R_k(Delta t))
  w5EpistemicUncertainty: number; // Incerteza da estimativa norm(sigma_k)
  adaptationProfile: string; // Explicação de qual perfil auto-adaptativo foi ativado
}

export type PedagogicalDirective =
  | 'explore_initial_baseline' // Poucos dados: sondar nível real sem saltar dificuldade
  | 'rebuild_foundations' // Lacuna conceitual detectada: descer dificuldade e focar base
  | 'reinforce_distractors' // Acerto com alta hesitação: manter nível e cobrar conceitos vizinhos
  | 'train_literal_traps' // Erro por pressa: cobrar pegadinhas sutis de leitura/exceções
  | 'spaced_memory_refresh' // Retenção R_k < 0.75: revisão espaçada de manutenção
  | 'advance_complexity'; // Domínio sólido confirmado: elevar dificuldade gradualmente

export interface SubjectCognitiveState {
  subjectId: string;
  subjectName: string;
  syllabusWeightP: number; // P_edital(k) in [0, 1]
  // Vetor de Estado Cognitivo S_k = (theta_k, sigma_k, tau_k, eta_k, rho_k, R_k(t))
  theta: number;
  sigma: number;
  normalizedMastery: number;
  normalizedUncertainty: number;
  meanTau: number;
  meanEta: number;
  errorRecurrenceRho: number;
  retentionR: number;
  memoryStabilityDays: number;
  needsSpacedReview: boolean;
  hoursUntilReviewDue: number;
  answeredCount: number;
  blankCount: number;
  isConfident: boolean;
  dominantQuadrant: BehavioralQuadrant | null;
  targetDifficultyB: number;
  recommendedLevel: KnowledgeLevel;
  pedagogicalDirective: PedagogicalDirective;
  priorityOmega: number; // Pontuação final Omega_k que governa a fila de streaming
  collectiveSampleSize: number; // Amostras reais da multidão usadas para calibrar a disciplina
  meanCollectiveDeltaB: number; // Desvio médio empírico de dificuldade aplicado (Delta b)
  meanCollectiveTimeGamma: number; // Multiplicador médio de tempo esperado (gamma_t)
  explainableDiagnosisPtBr: string;
}

export interface PlannedBatchSlot {
  subjectId: string;
  subjectName: string;
  topic: string;
  questionCount: number;
  targetDifficultyB: number;
  recommendedLevel: KnowledgeLevel;
  pedagogicalDirective: PedagogicalDirective;
  priorityOmega: number;
  weakKeywordsToTarget: string[];
}

export interface AutonomousDecisionReport {
  blueprintId: string;
  evaluatedAt: number;
  weightsUsed: PriorityWeights;
  subjectStates: SubjectCognitiveState[]; // Ordenado por maior prioridade Omega_k
  reviewQueueSubjects: SubjectCognitiveState[]; // Assuntos com R_k < 0.75 ou rho_k crítico
  nextBatchPlan: PlannedBatchSlot[];
}

export interface OfficialScoreSummary {
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  totalQuestions: number;
  penaltyAppliedPoints: number;
  netRawPoints: number; // Pontos líquidos após penalidade (ex.: Cebraspe certas - erradas)
  scaledScore: number; // Nota projetada na régua oficial do ExamBlueprint
  passingScore: number;
  passed: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Calibra automaticamente os pesos (w1..w5) conforme o estágio do candidato e a banca:
 * 1. Início de estudo (< 15 respostas): prioriza peso do edital (w1) e redução de incerteza (w5).
 * 2. Estudo em andamento (>= 15 respostas): transfere força para ataque a erros (w3), lacuna (w2) e esquecimento (w4).
 * 3. Banca com fator de penalidade (ex.: Cebraspe PF, 1 errada anula 1 certa): amplifica w3 e w5
 *    para blindar o aluno contra chutes e erros recorrentes que destroem a pontuação líquida.
 */
export function computeAdaptivePriorityWeights(
  blueprint: ExamBlueprint,
  totalAnsweredCount: number
): PriorityWeights {
  const isInitialExploration = totalAnsweredCount < 15;
  const hasBoardPenalty = blueprint.penaltyFactor > 0;

  let w1 = isInitialExploration ? 0.32 : 0.22;
  let w2 = isInitialExploration ? 0.16 : 0.22;
  let w3 = isInitialExploration ? 0.14 : 0.28;
  let w4 = isInitialExploration ? 0.10 : 0.18;
  let w5 = isInitialExploration ? 0.28 : 0.10;

  const reasons: string[] = [
    isInitialExploration
      ? 'Modo Sondagem Inicial (<15 itens)'
      : 'Modo Consolidação & Ataque a Lacunas',
  ];

  if (hasBoardPenalty) {
    w3 += 0.06 * Math.min(1.5, blueprint.penaltyFactor);
    w5 += 0.03;
    reasons.push(`Blindagem Anti-Penalidade (${blueprint.board}, fator -${blueprint.penaltyFactor})`);
  }

  const sum = w1 + w2 + w3 + w4 + w5;
  return {
    w1Syllabus: Number((w1 / sum).toFixed(4)),
    w2ProficiencyGap: Number((w2 / sum).toFixed(4)),
    w3ErrorRecurrence: Number((w3 / sum).toFixed(4)),
    w4ForgettingCurve: Number((w4 / sum).toFixed(4)),
    w5EpistemicUncertainty: Number((w5 / sum).toFixed(4)),
    adaptationProfile: reasons.join(' + '),
  };
}

function determineDirectiveAndAdjustedDifficulty(
  totalAttemptsCount: number,
  answeredCount: number,
  isConfident: boolean,
  baseTargetB: number,
  dominantQuadrant: BehavioralQuadrant | null,
  needsSpacedReview: boolean
): { directive: PedagogicalDirective; adjustedB: number } {
  if (totalAttemptsCount === 0) {
    return { directive: 'explore_initial_baseline', adjustedB: baseTargetB };
  }

  if (dominantQuadrant === 'deep_conceptual_gap') {
    // Reduz a dificuldade alvo para reconstruir os pré-requisitos antes de subir
    const lowered = clamp(baseTargetB - 0.40, -1.75, 1.85);
    return { directive: 'rebuild_foundations', adjustedB: Number(lowered.toFixed(3)) };
  }

  if (dominantQuadrant === 'fragile_guess_or_elimination') {
    // Congela subida de nível (remove o bônus +0.15) para consolidar distratores
    const frozen = clamp(baseTargetB - 0.15, -1.75, 1.85);
    return { directive: 'reinforce_distractors', adjustedB: Number(frozen.toFixed(3)) };
  }

  if (dominantQuadrant === 'rushed_attention_error') {
    return { directive: 'train_literal_traps', adjustedB: baseTargetB };
  }

  if (needsSpacedReview) {
    return { directive: 'spaced_memory_refresh', adjustedB: baseTargetB };
  }

  if (!isConfident || answeredCount < 3) {
    return { directive: 'explore_initial_baseline', adjustedB: baseTargetB };
  }

  return { directive: 'advance_complexity', adjustedB: baseTargetB };
}

function selectPriorityTopicAndKeywords(
  subject: ExamSubject,
  subjectAttempts: AttemptTelemetry[]
): { topic: string; weakKeywords: string[] } {
  if (subject.syllabusTopics.length === 0) {
    return { topic: subject.name, weakKeywords: [] };
  }

  // Contabiliza falhas/brancos recentes e cobertura por tópico do edital
  const topicStats = new Map<string, { attempts: number; issues: number }>();
  for (const t of subject.syllabusTopics) {
    topicStats.set(t, { attempts: 0, issues: 0 });
  }

  const recentWeakKeywords = new Set<string>();
  const sorted = [...subjectAttempts].sort((a, b) => b.timestamp - a.timestamp);

  for (const att of sorted) {
    const stat = topicStats.get(att.topic);
    if (stat) {
      stat.attempts += 1;
      if (att.isCorrect !== true) {
        stat.issues += 1;
      }
    }
    if (att.isCorrect !== true && recentWeakKeywords.size < 6) {
      for (const kw of att.keywords || []) {
        if (recentWeakKeywords.size < 6) recentWeakKeywords.add(kw);
      }
    }
  }

  // Prioriza: 1º tópico com maior taxa de erro/branco recente; 2º tópico ainda inédito (0 tentativas)
  let bestTopic = subject.syllabusTopics[0];
  let bestScore = -1;

  for (const t of subject.syllabusTopics) {
    const stat = topicStats.get(t)!;
    const unseenBonus = stat.attempts === 0 ? 0.65 : 0;
    const issueScore = stat.attempts > 0 ? stat.issues / stat.attempts : 0;
    const combined = issueScore + unseenBonus;
    if (combined > bestScore) {
      bestScore = combined;
      bestTopic = t;
    }
  }

  return {
    topic: bestTopic,
    weakKeywords: Array.from(recentWeakKeywords),
  };
}

/**
 * Avalia todas as disciplinas do concurso ativo, constrói o vetor S_k, calcula Omega_k
 * e planeja autonomamente o próximo lote de questões para o Streaming AI.
 */
export function evaluateCognitiveProfileAndPlanBatch(
  blueprint: ExamBlueprint,
  allAttempts: AttemptTelemetry[],
  batchSize: number = 6,
  nowTimestampMs: number = Date.now(),
  calibrationMap?: CollectiveCalibrationMap
): AutonomousDecisionReport {
  const blueprintAttempts = allAttempts.filter((a) => a.blueprintId === blueprint.id);
  const totalAnswered = blueprintAttempts.filter((a) => a.isCorrect !== null).length;
  const weights = computeAdaptivePriorityWeights(blueprint, totalAnswered);

  const states: SubjectCognitiveState[] = blueprint.subjects.map((subject) => {
    const rawSubjAttempts = blueprintAttempts.filter((a) => a.subjectId === subject.id);

    // Aplica encolhimento Bayesiano Empírico (Delta b_g e gamma_{t,g}) em cada tentativa da matéria
    const subjAttempts = rawSubjAttempts.map(
      (a) => applyCollectiveCalibrationToAttempt(a, calibrationMap).calibratedAttempt
    );

    const irt = estimateSubjectProficiency(subjAttempts);
    const mem = evaluateSubjectBehaviorAndMemory(
      subjAttempts,
      nowTimestampMs,
      (att) => applyCollectiveCalibrationToAttempt(att, calibrationMap).timeMultiplierGamma
    );

    // Consolida estatísticas de calibração coletiva presentes nos tópicos desta disciplina
    let collectiveSampleSize = 0;
    let deltaBSum = 0;
    let gammaTSum = 0;
    let calibratedTopicsCount = 0;

    if (calibrationMap) {
      for (const topic of subject.syllabusTopics) {
        const cal = calibrationMap[buildTopicCalibrationKey(subject.id, topic)];
        if (cal && cal.sampleSizeN > 0) {
          collectiveSampleSize += cal.sampleSizeN;
          deltaBSum += cal.difficultyShiftDeltaB;
          gammaTSum += cal.timeMultiplierGamma;
          calibratedTopicsCount += 1;
        }
      }
    }

    const meanCollectiveDeltaB =
      calibratedTopicsCount > 0 ? Number((deltaBSum / calibratedTopicsCount).toFixed(3)) : 0;
    const meanCollectiveTimeGamma =
      calibratedTopicsCount > 0 ? Number((gammaTSum / calibratedTopicsCount).toFixed(3)) : 1.0;

    const syllabusWeightP = Number((subject.weightPercent / 100).toFixed(4));
    const normalizedUncertainty = Number(
      clamp(irt.sigma / PRIOR_SIGMA_0, 0, 1).toFixed(4)
    );

    const { directive, adjustedB } = determineDirectiveAndAdjustedDifficulty(
      subjAttempts.length,
      irt.answeredCount,
      irt.isConfident,
      irt.targetDifficultyB,
      mem.dominantQuadrant,
      mem.needsSpacedReview && subjAttempts.length > 0
    );

    const recommendedLevel = difficultyBToLevel(adjustedB);

    // Equação 3.5: Função de Utilidade Omega_k
    const priorityOmega = Number(
      (
        weights.w1Syllabus * syllabusWeightP +
        weights.w2ProficiencyGap * (1 - irt.normalizedMastery) +
        weights.w3ErrorRecurrence * mem.errorRecurrenceRho +
        weights.w4ForgettingCurve * (1 - mem.retentionR) +
        weights.w5EpistemicUncertainty * normalizedUncertainty
      ).toFixed(4)
    );

    const diagnosisParts: string[] = [
      `Proficiência θ=${irt.theta >= 0 ? '+' : ''}${irt.theta.toFixed(2)} (±${irt.sigma.toFixed(2)})`,
    ];

    if (subjAttempts.length === 0) {
      diagnosisParts.push('Assunto ainda não sondado — priorizado pelo peso do edital e incerteza máxima.');
    } else {
      if (mem.latestAttemptDiagnosis) {
        diagnosisParts.push(mem.latestAttemptDiagnosis.summaryPtBr);
      }
      if (mem.needsSpacedReview) {
        diagnosisParts.push(
          `Alerta Ebbinghaus: retenção caiu para ${Math.round(mem.retentionR * 100)}% (<75%) — revisão imediata.`
        );
      } else {
        diagnosisParts.push(
          `Retenção estimada: ${Math.round(mem.retentionR * 100)}% (próxima revisão em ~${mem.hoursUntilReviewDue}h).`
        );
      }
    }

    if (collectiveSampleSize > 0) {
      const dSign = meanCollectiveDeltaB >= 0 ? '+' : '';
      diagnosisParts.push(
        `Multidão (n=${collectiveSampleSize}): Δb=${dSign}${meanCollectiveDeltaB.toFixed(2)}, ritmo ${meanCollectiveTimeGamma.toFixed(2)}x.`
      );
    }

    return {
      subjectId: subject.id,
      subjectName: subject.name,
      syllabusWeightP,
      theta: irt.theta,
      sigma: irt.sigma,
      normalizedMastery: irt.normalizedMastery,
      normalizedUncertainty,
      meanTau: mem.meanTau,
      meanEta: mem.meanEta,
      errorRecurrenceRho: mem.errorRecurrenceRho,
      retentionR: mem.retentionR,
      memoryStabilityDays: mem.memoryStabilityDays,
      needsSpacedReview: subjAttempts.length > 0 && mem.needsSpacedReview,
      hoursUntilReviewDue: mem.hoursUntilReviewDue,
      answeredCount: irt.answeredCount,
      blankCount: irt.blankCount,
      isConfident: irt.isConfident,
      dominantQuadrant: mem.dominantQuadrant,
      targetDifficultyB: adjustedB,
      recommendedLevel,
      pedagogicalDirective: directive,
      priorityOmega,
      collectiveSampleSize,
      meanCollectiveDeltaB,
      meanCollectiveTimeGamma,
      explainableDiagnosisPtBr: diagnosisParts.join(' | '),
    };
  });

  // Ordena da maior urgência Omega_k para a menor
  states.sort((a, b) => b.priorityOmega - a.priorityOmega);

  const reviewQueueSubjects = states.filter(
    (s) => s.needsSpacedReview || s.errorRecurrenceRho >= 0.45
  );

  // Aloca os slots do próximo lote proporcionalmente a (Omega_k)^1.8 entre as top disciplinas
  const safeBatchSize = Math.max(1, Math.round(batchSize));
  const topCandidates = states.slice(0, Math.min(3, states.length));
  const poweredWeights = topCandidates.map((s) => Math.pow(Math.max(0.01, s.priorityOmega), 1.8));
  const poweredSum = poweredWeights.reduce((acc, v) => acc + v, 0);

  let allocatedTotal = 0;
  const rawCounts = poweredWeights.map((pw) => {
    const c = Math.max(1, Math.round((pw / poweredSum) * safeBatchSize));
    allocatedTotal += c;
    return c;
  });

  // Ajusta resíduo de arredondamento para bater exatamente com batchSize
  while (allocatedTotal > safeBatchSize) {
    const lastNonZeroIdx = rawCounts.findLastIndex((c) => c > 1);
    if (lastNonZeroIdx === -1) {
      rawCounts[rawCounts.length - 1] = Math.max(0, rawCounts[rawCounts.length - 1] - 1);
    } else {
      rawCounts[lastNonZeroIdx] -= 1;
    }
    allocatedTotal -= 1;
  }
  while (allocatedTotal < safeBatchSize) {
    rawCounts[0] += 1;
    allocatedTotal += 1;
  }

  const nextBatchPlan: PlannedBatchSlot[] = [];
  topCandidates.forEach((state, idx) => {
    const count = rawCounts[idx];
    if (count <= 0) return;

    const subjectSchema = blueprint.subjects.find((s) => s.id === state.subjectId)!;
    const subjAttempts = blueprintAttempts.filter((a) => a.subjectId === state.subjectId);
    const { topic, weakKeywords } = selectPriorityTopicAndKeywords(subjectSchema, subjAttempts);

    nextBatchPlan.push({
      subjectId: state.subjectId,
      subjectName: state.subjectName,
      topic,
      questionCount: count,
      targetDifficultyB: state.targetDifficultyB,
      recommendedLevel: state.recommendedLevel,
      pedagogicalDirective: state.pedagogicalDirective,
      priorityOmega: state.priorityOmega,
      weakKeywordsToTarget: weakKeywords,
    });
  });

  return {
    blueprintId: blueprint.id,
    evaluatedAt: nowTimestampMs,
    weightsUsed: weights,
    subjectStates: states,
    reviewQueueSubjects,
    nextBatchPlan,
  };
}

/**
 * Calcula a pontuação oficial respeitando a régua e o fator de penalidade de qualquer edital
 * (ex.: Cebraspe PF com 1 errada anulando 1 certa vs. AWS régua 100..1000 sem penalidade).
 */
export function computeOfficialExamScore(
  blueprint: ExamBlueprint,
  attempts: AttemptTelemetry[]
): OfficialScoreSummary {
  const totalQuestions = attempts.length;
  const { min, max, passingScore } = blueprint.scoringScale;

  if (totalQuestions === 0) {
    return {
      correctCount: 0,
      wrongCount: 0,
      blankCount: 0,
      totalQuestions: 0,
      penaltyAppliedPoints: 0,
      netRawPoints: 0,
      scaledScore: min,
      passingScore,
      passed: false,
    };
  }

  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  for (const att of attempts) {
    if (att.isCorrect === true) correctCount++;
    else if (att.isCorrect === false) wrongCount++;
    else blankCount++;
  }

  const penaltyAppliedPoints = Number((wrongCount * blueprint.penaltyFactor).toFixed(2));
  const netRawPoints = Number(Math.max(0, correctCount - penaltyAppliedPoints).toFixed(2));
  const netRatio = netRawPoints / totalQuestions;
  const scaledScore = Number((min + netRatio * (max - min)).toFixed(1));

  return {
    correctCount,
    wrongCount,
    blankCount,
    totalQuestions,
    penaltyAppliedPoints,
    netRawPoints,
    scaledScore,
    passingScore,
    passed: scaledScore >= passingScore,
  };
}
