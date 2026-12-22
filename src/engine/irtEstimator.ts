import type { AttemptTelemetry, KnowledgeLevel } from '../types/telemetry.ts';

// Limites da escala de proficiência latente theta_k
export const THETA_MIN = -3.0;
export const THETA_MAX = 3.0;

// Prior Bayesiano inicial: theta ~ N(0, 1.5^2) => incerteza inicial sigma_0 = 1.5
export const PRIOR_THETA_MEAN = 0.0;
export const PRIOR_SIGMA_0 = 1.5;

// Limiar de confiança epistêmica: acima disso o sistema trava promoções agressivas de nível
export const SIGMA_CONFIDENCE_THRESHOLD = 0.65;

// Âncoras canônicas de dificuldade b_i in [-2, +2] para os 4 níveis pedagógicos
export const LEVEL_DIFFICULTY_ANCHORS: Record<KnowledgeLevel, number> = {
  iniciante: -1.25,
  intermediario: -0.25,
  avancado: 0.75,
  especialista: 1.65,
};

export interface IrtEstimateResult {
  theta: number; // Proficiência latente estimada em [-3.0, +3.0]
  sigma: number; // Índice de incerteza epistêmica (erro padrão posterior)
  normalizedMastery: number; // norm(theta_k) em [0, 1] para uso na prioridade Omega_k
  answeredCount: number; // Questões efetivamente marcadas (exclui em branco)
  blankCount: number; // Questões deixadas em branco (isCorrect === null, típico Cebraspe)
  isConfident: boolean; // true somente quando sigma <= SIGMA_CONFIDENCE_THRESHOLD
  recommendedLevel: KnowledgeLevel;
  targetDifficultyB: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Probabilidade de acerto no Modelo Logístico de 3 Parâmetros (TRI 3PL):
 * P(U_i = 1 | theta) = c_i + (1 - c_i) / (1 + exp(-a_i * (theta - b_i)))
 */
export function computeItemProbability3PL(
  theta: number,
  difficultyB: number,
  discriminationA: number,
  guessingC: number
): number {
  const a = Math.max(0.2, discriminationA);
  const c = clamp(guessingC, 0, 0.55);
  const exponent = clamp(-a * (theta - difficultyB), -30, 30);
  const logistic = 1 / (1 + Math.exp(exponent));
  return c + (1 - c) * logistic;
}

/**
 * Informação de Fisher do item i no modelo 3PL:
 * I_i(theta) = a_i^2 * ((P_i - c_i) / (1 - c_i))^2 * ((1 - P_i) / P_i)
 *
 * Propriedade psicométrica chave: se o aluno tem theta baixo e tenta questão muito difícil
 * no Cebraspe (c_i = 0.50), P_i fica próximo de c_i e I_i(theta) tende a ZERO (desmascara chute).
 */
export function computeFisherInformation3PL(
  theta: number,
  difficultyB: number,
  discriminationA: number,
  guessingC: number
): number {
  const a = Math.max(0.2, discriminationA);
  const c = clamp(guessingC, 0, 0.55);
  const p = clamp(computeItemProbability3PL(theta, difficultyB, discriminationA, c), 1e-6, 1 - 1e-6);

  const effectiveStar = (p - c) / (1 - c);
  return a * a * effectiveStar * effectiveStar * ((1 - p) / p);
}

/**
 * Converte theta_k in [-3, +3] para escala normalizada [0, 1] via sigmoide suave centrada em 0.
 */
export function normalizeTheta(theta: number): number {
  return 1 / (1 + Math.exp(-theta));
}

/**
 * Mapeia uma dificuldade contínua b_i para um dos 4 níveis pedagógicos.
 */
export function difficultyBToLevel(difficultyB: number): KnowledgeLevel {
  if (difficultyB < -0.75) return 'iniciante';
  if (difficultyB < 0.30) return 'intermediario';
  if (difficultyB < 1.25) return 'avancado';
  return 'especialista';
}

/**
 * Estima (theta_k, sigma_k) via Maximum A Posteriori (MAP Bayesiano com Newton-Raphson amortecido).
 * - Questões em branco (isCorrect === null) NÃO penalizam theta como erro falso,
 *   mas também NÃO aumentam a informação de Fisher (mantendo sigma_k alto para continuar sondando).
 */
export function estimateSubjectProficiency(attempts: AttemptTelemetry[]): IrtEstimateResult {
  const answered = attempts.filter((att) => att.isCorrect !== null);
  const blankCount = attempts.length - answered.length;
  const priorPrecision = 1 / (PRIOR_SIGMA_0 * PRIOR_SIGMA_0);

  if (answered.length === 0) {
    return {
      theta: PRIOR_THETA_MEAN,
      sigma: PRIOR_SIGMA_0,
      normalizedMastery: normalizeTheta(PRIOR_THETA_MEAN),
      answeredCount: 0,
      blankCount,
      isConfident: false,
      recommendedLevel: 'intermediario',
      targetDifficultyB: LEVEL_DIFFICULTY_ANCHORS.intermediario,
    };
  }

  let theta = PRIOR_THETA_MEAN;
  const MAX_ITERATIONS = 25;
  const CONVERGENCE_TOL = 1e-4;

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    // Gradiente e curvatura (informação observada esperada) iniciam com o prior Gaussiano
    let gradient = -(theta - PRIOR_THETA_MEAN) * priorPrecision;
    let totalInformation = priorPrecision;

    for (const item of answered) {
      const u = item.isCorrect ? 1 : 0;
      const a = Math.max(0.2, item.discriminationA);
      const b = clamp(item.difficultyB, -2.5, 2.5);
      const c = clamp(item.guessingC, 0, 0.55);

      const p = clamp(computeItemProbability3PL(theta, b, a, c), 1e-6, 1 - 1e-6);
      const pStar = (p - c) / (1 - c);

      gradient += a * pStar * ((u - p) / p);
      totalInformation += a * a * pStar * pStar * ((1 - p) / p);
    }

    // Passo de Newton limitado a [-0.75, +0.75] por iteração para estabilidade numérica absoluta
    const step = clamp(gradient / Math.max(totalInformation, 1e-4), -0.75, 0.75);
    theta = clamp(theta + step, THETA_MIN, THETA_MAX);

    if (Math.abs(step) < CONVERGENCE_TOL) {
      break;
    }
  }

  // Recalcula a Informação de Fisher final no ponto de convergência theta_hat
  let finalInformation = priorPrecision;
  for (const item of answered) {
    finalInformation += computeFisherInformation3PL(
      theta,
      clamp(item.difficultyB, -2.5, 2.5),
      item.discriminationA,
      item.guessingC
    );
  }

  const sigma = Number((1 / Math.sqrt(finalInformation)).toFixed(4));
  const cleanTheta = Number(theta.toFixed(4));
  const isConfident = sigma <= SIGMA_CONFIDENCE_THRESHOLD;

  // Honestidade Epistêmica: enquanto sigma > limiar, amortece subidas acima do nível intermediário
  // (fator de confiança cresce conforme sigma cai de 1.5 até SIGMA_CONFIDENCE_THRESHOLD)
  const confidenceRatio = clamp(
    (PRIOR_SIGMA_0 - sigma) / (PRIOR_SIGMA_0 - SIGMA_CONFIDENCE_THRESHOLD),
    0.25,
    1.0
  );

  // Zona de desenvolvimento proximal: mira levemente acima de theta (+0.15), mas freada pela incerteza se theta > 0
  const rawTargetB = cleanTheta + 0.15;
  const guardedTargetB =
    rawTargetB > 0 && !isConfident ? rawTargetB * confidenceRatio : rawTargetB;
  const targetDifficultyB = Number(clamp(guardedTargetB, -1.75, 1.85).toFixed(3));

  return {
    theta: cleanTheta,
    sigma,
    normalizedMastery: Number(normalizeTheta(cleanTheta).toFixed(4)),
    answeredCount: answered.length,
    blankCount,
    isConfident,
    recommendedLevel: difficultyBToLevel(targetDifficultyB),
    targetDifficultyB,
  };
}
