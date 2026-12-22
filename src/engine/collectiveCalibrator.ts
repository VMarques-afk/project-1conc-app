import type { AttemptTelemetry } from '../types/telemetry.ts';
import { computeExpectedTimeSeconds } from './behavioralAndMemory.ts';

/**
 * Constante de estabilização de Bühlmann-Straub (Empirical Bayes Prior Pseudo-Count):
 * Com kappa = 20, são necessárias 20 respostas coletivas para a multidão atingir 50% de peso,
 * impedindo que amostras minúsculas (n = 2 ou 3) distorçam a dificuldade b_i ou o tempo esperado.
 */
export const EMPIRICAL_CREDIBILITY_KAPPA = 20;

export interface RawCollectiveTopicStats {
  subjectId: string;
  topic: string;
  totalAttempts: number;
  answeredAttempts: number;
  empiricalAccuracy: number; // p_hat in [0, 1] (excluindo itens em branco)
  meanPriorB: number; // b_0 médio atribuído originalmente pela IA
  meanDiscriminationA: number;
  meanGuessingC: number;
  medianTimeSeconds: number; // Mediana P50 real (robusta contra outliers de aba esquecida)
  meanWordCount: number;
  avgOptionSwitches: number;
}

export interface CalibratedTopicParameters {
  key: string; // `${subjectId}::${topic}`
  subjectId: string;
  topic: string;
  sampleSizeN: number;
  credibilityAlpha: number; // alpha(n) = n / (n + kappa) in [0, 1)
  collectiveUncertaintySigma: number; // sigma_col = sqrt(1 - alpha) in (0, 1] (Honestidade Epistêmica)
  inferredEmpiricalB: number; // b_emp obtido pela inversão analítica do modelo logístico 3PL
  difficultyShiftDeltaB: number; // Delta b = alpha * (b_emp - meanPriorB)
  timeMultiplierGamma: number; // Fator multiplicativo real sobre t_esp(b_i, L_i)
  blankOmissionRate: number; // Taxa coletiva de omissão estratégica (em branco) no tópico
  calibrationSummaryPtBr: string;
}

export type CollectiveCalibrationMap = Record<string, CalibratedTopicParameters>;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function buildTopicCalibrationKey(subjectId: string, topic: string): string {
  return `${subjectId.trim()}::${topic.trim()}`;
}

/**
 * Inversão Analítica do Modelo Logístico TRI de 3 Parâmetros (sob população centrada theta_pop = 0):
 * Dado P(U=1 | theta=0) = c + (1 - c) / (1 + exp(a * b_emp)), isolamos b_emp:
 *   p* = clamp((p_hat - c) / (1 - c), eps, 1 - eps)
 *   b_emp = -(1 / a) * ln(p* / (1 - p*))
 *
 * Exemplo Cebraspe (c = 0.50, a = 1.25):
 * - Se a multidão acerta p_hat = 0.75 => p* = 0.50 => b_emp = 0.00 (dificuldade mediana exata!)
 * - Se a multidão acerta p_hat = 0.56 (quase chute) => p* = 0.12 => b_emp = +1.59 (questão muito difícil!)
 * - Se a multidão acerta p_hat = 0.92 => p* = 0.84 => b_emp = -1.33 (questão fácil!)
 */
export function invert3PLForEmpiricalDifficultyB(
  empiricalAccuracy: number,
  guessingC: number,
  discriminationA: number
): number {
  const c = clamp(guessingC, 0, 0.55);
  const a = Math.max(0.4, discriminationA);
  const EPS = 0.035;

  const pStar = clamp((empiricalAccuracy - c) / (1 - c), EPS, 1 - EPS);
  const logit = Math.log(pStar / (1 - pStar));
  const bEmp = -(1 / a) * logit;

  return Number(clamp(bEmp, -2.2, 2.2).toFixed(4));
}

/**
 * Calcula os parâmetros auto-calibrados via Empirical Bayes Shrinkage para um tópico do edital.
 */
export function calibrateSingleTopic(
  raw: RawCollectiveTopicStats,
  kappa: number = EMPIRICAL_CREDIBILITY_KAPPA
): CalibratedTopicParameters {
  const n = Math.max(0, Math.round(raw.answeredAttempts));
  const total = Math.max(n, Math.round(raw.totalAttempts));
  const blankRate = total > 0 ? Number(((total - n) / total).toFixed(3)) : 0;

  // Peso de credibilidade Bühlmann-Straub e incerteza epistêmica residual
  const alpha = Number((n / (n + Math.max(1, kappa))).toFixed(4));
  const sigmaCol = Number(Math.sqrt(1 - alpha).toFixed(4));

  const bEmp = invert3PLForEmpiricalDifficultyB(
    raw.empiricalAccuracy,
    raw.meanGuessingC,
    raw.meanDiscriminationA
  );

  // Encolhimento Bayesiano do desvio de dificuldade: Delta b = alpha * (b_emp - b_0)
  const rawDeltaB = bEmp - raw.meanPriorB;
  const difficultyShiftDeltaB = Number(clamp(alpha * rawDeltaB, -1.5, 1.5).toFixed(4));

  // Recalibração do tempo esperado usando a mediana empírica P50 contra o tempo teórico a priori
  const priorTheoreticalTime = computeExpectedTimeSeconds(
    raw.meanPriorB,
    Math.max(12, raw.meanWordCount)
  );
  const observedRatio = clamp(
    Math.max(3, raw.medianTimeSeconds) / Math.max(5, priorTheoreticalTime),
    0.55,
    2.45
  );
  const timeMultiplierGamma = Number(
    ((1 - alpha) * 1.0 + alpha * observedRatio).toFixed(4)
  );

  const deltaSign = difficultyShiftDeltaB >= 0 ? '+' : '';
  const summary =
    n === 0
      ? 'Sem amostra coletiva ainda (usando modelo teórico puro).'
      : `Calibração Coletiva (n=${n}, α=${Math.round(alpha * 100)}%, ±σ=${sigmaCol.toFixed(2)}): Δb=${deltaSign}${difficultyShiftDeltaB.toFixed(2)} | Fator temporal γ=${timeMultiplierGamma.toFixed(2)}x`;

  return {
    key: buildTopicCalibrationKey(raw.subjectId, raw.topic),
    subjectId: raw.subjectId,
    topic: raw.topic,
    sampleSizeN: n,
    credibilityAlpha: alpha,
    collectiveUncertaintySigma: sigmaCol,
    inferredEmpiricalB: bEmp,
    difficultyShiftDeltaB,
    timeMultiplierGamma,
    blankOmissionRate: blankRate,
    calibrationSummaryPtBr: summary,
  };
}

/**
 * Converte a lista agregada vinda da RPC do Supabase em um dicionário O(1) de consulta rápida.
 */
export function buildCollectiveCalibrationMap(
  statsList: RawCollectiveTopicStats[],
  kappa: number = EMPIRICAL_CREDIBILITY_KAPPA
): CollectiveCalibrationMap {
  const map: CollectiveCalibrationMap = {};
  for (const row of statsList) {
    const calibrated = calibrateSingleTopic(row, kappa);
    map[calibrated.key] = calibrated;
  }
  return map;
}

/**
 * Aplica os ajustes coletivos (Delta b_g) sobre uma tentativa individual antes de rodar a TRI
 * e devolve também o multiplicador temporal (gamma_{t,g}) para o diagnóstico de hesitação!
 */
export function applyCollectiveCalibrationToAttempt(
  attempt: AttemptTelemetry,
  calibrationMap?: CollectiveCalibrationMap
): {
  calibratedAttempt: AttemptTelemetry;
  timeMultiplierGamma: number;
  calibrationApplied: CalibratedTopicParameters | null;
} {
  if (!calibrationMap) {
    return {
      calibratedAttempt: attempt,
      timeMultiplierGamma: 1.0,
      calibrationApplied: null,
    };
  }

  const key = buildTopicCalibrationKey(attempt.subjectId, attempt.topic);
  const topicCal = calibrationMap[key];

  if (!topicCal || topicCal.sampleSizeN === 0) {
    return {
      calibratedAttempt: attempt,
      timeMultiplierGamma: 1.0,
      calibrationApplied: null,
    };
  }

  const adjustedB = Number(
    clamp(attempt.difficultyB + topicCal.difficultyShiftDeltaB, -2.2, 2.2).toFixed(3)
  );

  return {
    calibratedAttempt: {
      ...attempt,
      difficultyB: adjustedB,
    },
    timeMultiplierGamma: topicCal.timeMultiplierGamma,
    calibrationApplied: topicCal,
  };
}
