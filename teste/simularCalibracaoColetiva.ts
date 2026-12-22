import { getGuessingParameterC } from '../src/types/examBlueprint.ts';
import type { AttemptTelemetry } from '../src/types/telemetry.ts';
import { resolveBlueprintById } from '../src/data/presets.ts';
import {
  type RawCollectiveTopicStats,
  buildCollectiveCalibrationMap,
} from '../src/engine/collectiveCalibrator.ts';
import { evaluateCognitiveProfileAndPlanBatch } from '../src/engine/decisionEngine.ts';

const NOW = Date.now();
const pf = resolveBlueprintById('pf-agente-2026');
const cGuess = getGuessingParameterC(pf.questionFormat); // 0.50 (Cebraspe)

// Tentativas reais de um candidato em duas situações clássicas da PF:
const candidateAttempts: AttemptTelemetry[] = [
  // 1) Contabilidade PF: enunciado curto (26 palavras, b_0 = 0.10), mas exige montar Balanço/DRE no papel!
  //    O candidato ACERTOU levando 52 segundos e conferindo 1 troca (m_i = 1).
  {
    questionId: 'q-contab-dre',
    blueprintId: pf.id,
    subjectId: 'pf-rlm-contabilidade',
    topic: 'Patrimônio, Escrituração e Demonstrações Contábeis',
    keywords: ['DRE', 'Equação Patrimonial'],
    difficultyB: 0.10,
    discriminationA: 1.30,
    guessingC: cGuess,
    wordCount: 26,
    timeSpentSeconds: 52,
    optionSwitches: 1,
    selectedOptionIds: ['C'],
    isCorrect: true,
    timestamp: NOW - 10_000,
  },
  // 2) TI PF: a IA classificou como item fácil (b_0 = -0.60), mas continha pegadinha sutil de RFC TLS 1.3
  //    e o candidato ACERTOU com firmeza!
  {
    questionId: 'q-ti-tls13',
    blueprintId: pf.id,
    subjectId: 'pf-ti',
    topic: 'Segurança da Informação, Criptografia e Malwares',
    keywords: ['TLS 1.3', 'Forward Secrecy'],
    difficultyB: -0.60,
    discriminationA: 1.35,
    guessingC: cGuess,
    wordCount: 34,
    timeSpentSeconds: 24,
    optionSwitches: 0,
    selectedOptionIds: ['E'],
    isCorrect: true,
    timestamp: NOW - 5_000,
  },
];

// Dados agregados vindos da multidão no Supabase (topic_collective_aggregates):
const crowdStatsFromSupabase: RawCollectiveTopicStats[] = [
  {
    subjectId: 'pf-rlm-contabilidade',
    topic: 'Patrimônio, Escrituração e Demonstrações Contábeis',
    totalAttempts: 90,
    answeredAttempts: 80, // alpha = 80 / (80 + 20) = 80% de credibilidade empírica!
    empiricalAccuracy: 0.72,
    meanPriorB: 0.10,
    meanDiscriminationA: 1.30,
    meanGuessingC: cGuess,
    medianTimeSeconds: 54.0, // Mediana real dos concurseiros fazendo a conta = 54s!
    meanWordCount: 26,
    avgOptionSwitches: 0.8,
  },
  {
    subjectId: 'pf-ti',
    topic: 'Segurança da Informação, Criptografia e Malwares',
    totalAttempts: 130,
    answeredAttempts: 120, // alpha = 120 / (120 + 20) = 85.7% de credibilidade empírica!
    empiricalAccuracy: 0.57, // No Cebraspe (chute 50%), 57% de acerto prova que a questão é DIFICÍLIMA!
    meanPriorB: -0.60,
    meanDiscriminationA: 1.35,
    meanGuessingC: cGuess,
    medianTimeSeconds: 27.0,
    meanWordCount: 34,
    avgOptionSwitches: 0.9,
  },
];

const reportWithoutCrowd = evaluateCognitiveProfileAndPlanBatch(pf, candidateAttempts, 6, NOW);
const calibrationMap = buildCollectiveCalibrationMap(crowdStatsFromSupabase);
const reportWithCrowd = evaluateCognitiveProfileAndPlanBatch(
  pf,
  candidateAttempts,
  6,
  NOW,
  calibrationMap
);

console.log('=========================================================================');
console.log('COMPARATIVO FASE 8D: MOTOR ISOLADO vs. AUTO-CALIBRADO PELA MULTIDAO (PF)');
console.log('=========================================================================\n');

for (const subjId of ['pf-rlm-contabilidade', 'pf-ti']) {
  const before = reportWithoutCrowd.subjectStates.find((s) => s.subjectId === subjId)!;
  const after = reportWithCrowd.subjectStates.find((s) => s.subjectId === subjId)!;

  console.log(`>>> DISCIPLINA: ${before.subjectName}`);
  console.log(
    `  [SEM MULTIDAO] θ=${before.theta.toFixed(3)} | τ=${before.meanTau} | η=${before.meanEta} | Diretiva: ${before.pedagogicalDirective}`
  );
  console.log(`                 Diag: ${before.explainableDiagnosisPtBr}`);
  console.log(
    `  [COM MULTIDAO] θ=${after.theta.toFixed(3)} | τ=${after.meanTau} | η=${after.meanEta} | Diretiva: ${after.pedagogicalDirective}`
  );
  console.log(`                 Diag: ${after.explainableDiagnosisPtBr}\n`);
}
