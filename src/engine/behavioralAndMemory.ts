import type { AttemptTelemetry } from '../types/telemetry.ts';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

// Taxa de decaimento exponencial lambda para dar peso maior às tentativas recentes em rho_k
export const RECENCY_DECAY_LAMBDA = 0.25;

// Limiar oficial da Curva de Ebbinghaus: abaixo de 75% de retenção dispara revisão automática
export const RETENTION_REVIEW_THRESHOLD = 0.75;

// Estabilidade base inicial da memória (em dias) na primeira exposição ao assunto
export const INITIAL_MEMORY_STABILITY_DAYS = 2.5;
export const MAX_MEMORY_STABILITY_DAYS = 90.0;
export const MIN_MEMORY_STABILITY_DAYS = 0.75;

export type BehavioralQuadrant =
  | 'solid_mastery' // Acerto + Baixa Hesitação (eta < 0.3)
  | 'consolidated_with_effort' // Acerto + Hesitação Moderada (0.3 <= eta < 0.6)
  | 'fragile_guess_or_elimination' // Acerto + Alta Hesitação (eta >= 0.6) -> provável chute/eliminação
  | 'rushed_attention_error' // Erro + Tempo Muito Curto (tau < 0.4) -> leitura apressada
  | 'misconception_or_trap' // Erro + Tempo Normal (0.4 <= tau <= 1.4) -> caiu na pegadinha da banca
  | 'deep_conceptual_gap' // Erro + Tempo Longo (tau > 1.4) -> lacuna conceitual real
  | 'strategic_blank'; // Em branco (Cebraspe) -> proteção de nota, mas lacuna de confiança

export interface AttemptBehavioralDiagnosis {
  expectedTimeSeconds: number; // t_esp(b_i, L_i)
  tau: number; // Razão temporal normalizada: t_i / t_esp
  eta: number; // Índice de hesitação cognitiva em [0, 1]
  quadrant: BehavioralQuadrant;
  summaryPtBr: string; // Diagnóstico explicável pronto para UI / Cards da Home
}

export interface SubjectMemoryAndBehaviorMetrics {
  meanTau: number; // tau_k ponderado pelas tentativas recentes
  meanEta: number; // eta_k ponderado pelas tentativas recentes
  errorRecurrenceRho: number; // rho_k in [0, 1] com decaimento exponencial
  memoryStabilityDays: number; // M_k (estabilidade atual da memória em dias)
  daysSinceLastStudy: number | null; // Delta t em dias
  retentionR: number; // R_k(Delta t) = exp(-Delta t / M_k) in [0, 1]
  needsSpacedReview: boolean; // true quando já estudado e R_k(Delta t) < 0.75
  hoursUntilReviewDue: number; // Horas restantes até R_k cair abaixo de 0.75 (0 se já vencido)
  dominantQuadrant: BehavioralQuadrant | null;
  latestAttemptDiagnosis: AttemptBehavioralDiagnosis | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Tempo esperado de resolução t_esp(b_i, L_i) em segundos:
 * Combina tempo fixo de julgamento (12s) + leitura analítica (~160 palavras/min = 0.375s/palavra)
 * ajustado por multiplicador contínuo da dificuldade b_i.
 */
export function computeExpectedTimeSeconds(difficultyB: number, wordCount: number): number {
  const effectiveWords = Math.max(12, wordCount);
  const clampedB = clamp(difficultyB, -1.2, 2.0);
  const baseReadingAndDecision = 12 + 0.375 * effectiveWords;
  const difficultyMultiplier = 1 + 0.22 * clampedB;
  return Number((baseReadingAndDecision * difficultyMultiplier).toFixed(2));
}

/**
 * Analisa uma única questão respondida segundo as equações da Seção 3.3 + Fator Coletivo gamma_t:
 *   t_esp_cal = gamma_t * t_esp(b_i_cal, L_i)
 *   tau_i = t_i / t_esp_cal
 *   eta_i = min(1, 0.35 * m_i + 0.65 * max(0, tau_i - 1.3))
 */
export function diagnoseSingleAttempt(
  attempt: AttemptTelemetry,
  timeMultiplierGamma: number = 1.0
): AttemptBehavioralDiagnosis {
  const safeGamma = clamp(timeMultiplierGamma, 0.5, 2.6);
  const expectedTimeSeconds = Number(
    (computeExpectedTimeSeconds(attempt.difficultyB, attempt.wordCount) * safeGamma).toFixed(2)
  );
  const tau = Number((Math.max(0.5, attempt.timeSpentSeconds) / expectedTimeSeconds).toFixed(3));
  const switches = Math.max(0, attempt.optionSwitches);
  const eta = Number(
    Math.min(1, 0.35 * switches + 0.65 * Math.max(0, tau - 1.3)).toFixed(3)
  );

  if (attempt.isCorrect === null) {
    return {
      expectedTimeSeconds,
      tau,
      eta,
      quadrant: 'strategic_blank',
      summaryPtBr:
        'Omissão estratégica (em branco): evitou penalidade da banca, mas o tópico permanece sem confirmação de domínio.',
    };
  }

  if (attempt.isCorrect) {
    if (eta >= 0.6) {
      return {
        expectedTimeSeconds,
        tau,
        eta,
        quadrant: 'fragile_guess_or_elimination',
        summaryPtBr: `Domínio Frágil: acertou, mas com alta hesitação (${switches} troca(s), ritmo ${Math.round(tau * 100)}% do esperado) — reforço de distratores recomendado.`,
      };
    }
    if (eta < 0.3) {
      return {
        expectedTimeSeconds,
        tau,
        eta,
        quadrant: 'solid_mastery',
        summaryPtBr: 'Domínio Sólido: acerto seguro e fluido, elevando a estabilidade da memória.',
      };
    }
    return {
      expectedTimeSeconds,
      tau,
      eta,
      quadrant: 'consolidated_with_effort',
      summaryPtBr: 'Acerto Consciente: resolução correta com esforço analítico moderado.',
    };
  }

  // Casos de erro (isCorrect === false)
  if (tau < 0.4) {
    return {
      expectedTimeSeconds,
      tau,
      eta,
      quadrant: 'rushed_attention_error',
      summaryPtBr: `Leitura Apressada: respondeu em apenas ${Math.round(tau * 100)}% do tempo esperado — atenção a pegadinhas literais da banca.`,
    };
  }

  if (tau > 1.4) {
    return {
      expectedTimeSeconds,
      tau,
      eta,
      quadrant: 'deep_conceptual_gap',
      summaryPtBr: `Lacuna Conceitual: erro após tempo elevado (${Math.round(tau * 100)}% do esperado) — reduzir dificuldade e revisar base.`,
    };
  }

  return {
    expectedTimeSeconds,
    tau,
    eta,
    quadrant: 'misconception_or_trap',
    summaryPtBr:
      'Queda em Pegadinha: tempo de leitura adequado, mas houve confusão conceitual induzida pela banca.',
  };
}

/**
 * Consolida tau_k, eta_k, recorrência de erros rho_k e Curva de Ebbinghaus R_k(Delta t) para a disciplina k.
 */
export function evaluateSubjectBehaviorAndMemory(
  attempts: AttemptTelemetry[],
  nowTimestampMs: number = Date.now(),
  resolveTimeMultiplier?: (attempt: AttemptTelemetry) => number
): SubjectMemoryAndBehaviorMetrics {
  if (attempts.length === 0) {
    return {
      meanTau: 1.0,
      meanEta: 0.0,
      errorRecurrenceRho: 0.0,
      memoryStabilityDays: INITIAL_MEMORY_STABILITY_DAYS,
      daysSinceLastStudy: null,
      retentionR: 0.0, // Nunca estudado => retenção efetiva 0 para incentivar cobertura inicial do edital
      needsSpacedReview: false,
      hoursUntilReviewDue: 0,
      dominantQuadrant: null,
      latestAttemptDiagnosis: null,
    };
  }

  // Ordena cronologicamente para evoluir a estabilidade M_k e aplicar decaimento exponencial correto
  const sorted = [...attempts].sort((a, b) => a.timestamp - b.timestamp);
  const n = sorted.length;

  let weightSum = 0;
  let weightedErrorSum = 0;
  let weightedTauSum = 0;
  let weightedEtaSum = 0;

  let stabilityDays = INITIAL_MEMORY_STABILITY_DAYS;
  const quadrantCounts = new Map<BehavioralQuadrant, number>();
  let latestDiagnosis: AttemptBehavioralDiagnosis | null = null;

  for (let j = 0; j < n; j++) {
    const attempt = sorted[j];
    const gamma = resolveTimeMultiplier ? resolveTimeMultiplier(attempt) : 1.0;
    const diag = diagnoseSingleAttempt(attempt, gamma);
    latestDiagnosis = diag;

    // Peso exponencial recente: exp(-lambda * (N - 1 - j))
    const recencyWeight = Math.exp(-RECENCY_DECAY_LAMBDA * (n - 1 - j));
    weightSum += recencyWeight;
    weightedTauSum += diag.tau * recencyWeight;
    weightedEtaSum += diag.eta * recencyWeight;

    // Penalidade de recorrência E_j:
    // Erro = 1.0 | Em branco = 0.5 (lacuna não resolvida) | Acerto com alta hesitação = 0.25 | Acerto seguro = 0.0
    let errorSeverity = 0.0;
    if (attempt.isCorrect === false) {
      errorSeverity = 1.0;
    } else if (attempt.isCorrect === null) {
      errorSeverity = 0.5;
    } else if (diag.quadrant === 'fragile_guess_or_elimination') {
      errorSeverity = 0.25;
    }
    weightedErrorSum += errorSeverity * recencyWeight;

    // Evolução da estabilidade de memória M_k acoplada ao quadrante comportamental
    switch (diag.quadrant) {
      case 'solid_mastery':
        stabilityDays = clamp(stabilityDays * 1.38 + 0.75, MIN_MEMORY_STABILITY_DAYS, MAX_MEMORY_STABILITY_DAYS);
        break;
      case 'consolidated_with_effort':
        stabilityDays = clamp(stabilityDays * 1.18 + 0.35, MIN_MEMORY_STABILITY_DAYS, MAX_MEMORY_STABILITY_DAYS);
        break;
      case 'fragile_guess_or_elimination':
        // Acerto hesitante quase não estica a memória -> força revisão curta
        stabilityDays = clamp(stabilityDays * 1.03, MIN_MEMORY_STABILITY_DAYS, MAX_MEMORY_STABILITY_DAYS);
        break;
      case 'strategic_blank':
        stabilityDays = clamp(stabilityDays * 0.82, MIN_MEMORY_STABILITY_DAYS, MAX_MEMORY_STABILITY_DAYS);
        break;
      case 'rushed_attention_error':
      case 'misconception_or_trap':
        stabilityDays = clamp(stabilityDays * 0.62, MIN_MEMORY_STABILITY_DAYS, MAX_MEMORY_STABILITY_DAYS);
        break;
      case 'deep_conceptual_gap':
        stabilityDays = clamp(stabilityDays * 0.48, MIN_MEMORY_STABILITY_DAYS, MAX_MEMORY_STABILITY_DAYS);
        break;
    }

    quadrantCounts.set(diag.quadrant, (quadrantCounts.get(diag.quadrant) || 0) + recencyWeight);
  }

  const lastTimestamp = sorted[n - 1].timestamp;
  const daysSinceLastStudy = Math.max(0, (nowTimestampMs - lastTimestamp) / MS_PER_DAY);

  // Curva de Retenção de Ebbinghaus: R_k(Delta t) = exp(-Delta t / M_k)
  const retentionR = Number(Math.exp(-daysSinceLastStudy / stabilityDays).toFixed(4));

  // Tempo limite Delta t* em que R_k cruza 0.75: Delta t* = -M_k * ln(0.75)
  const reviewThresholdDays = -stabilityDays * Math.log(RETENTION_REVIEW_THRESHOLD);
  const remainingDays = Math.max(0, reviewThresholdDays - daysSinceLastStudy);
  const hoursUntilReviewDue = Math.round(remainingDays * 24);

  let dominantQuadrant: BehavioralQuadrant | null = null;
  let bestQuadrantScore = -1;
  for (const [quad, score] of quadrantCounts.entries()) {
    if (score > bestQuadrantScore) {
      bestQuadrantScore = score;
      dominantQuadrant = quad;
    }
  }

  return {
    meanTau: Number((weightedTauSum / weightSum).toFixed(3)),
    meanEta: Number((weightedEtaSum / weightSum).toFixed(3)),
    errorRecurrenceRho: Number(clamp(weightedErrorSum / weightSum, 0, 1).toFixed(4)),
    memoryStabilityDays: Number(stabilityDays.toFixed(2)),
    daysSinceLastStudy: Number(daysSinceLastStudy.toFixed(3)),
    retentionR,
    needsSpacedReview: retentionR < RETENTION_REVIEW_THRESHOLD,
    hoursUntilReviewDue,
    dominantQuadrant,
    latestAttemptDiagnosis: latestDiagnosis,
  };
}
