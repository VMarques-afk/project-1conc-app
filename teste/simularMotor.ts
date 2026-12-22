import { getGuessingParameterC } from '../src/types/examBlueprint.ts';
import type { AttemptTelemetry } from '../src/types/telemetry.ts';
import { resolveBlueprintById, validateBlueprint } from '../src/data/presets.ts';
import { StorageAdapter } from '../src/storage/storageAdapter.ts';
import {
  computeOfficialExamScore,
  evaluateCognitiveProfileAndPlanBatch,
} from '../src/engine/decisionEngine.ts';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const NOW = Date.now();

// 1. Carrega e valida o edital da Polícia Federal (Cebraspe)
const pfBlueprint = resolveBlueprintById('pf-agente-2026');
const validation = validateBlueprint(pfBlueprint);
const cGuess = getGuessingParameterC(pfBlueprint.questionFormat); // 0.50 (Certo/Errado)

console.log('======================================================================');
console.log(`SIMULACAO DO MOTOR AUTONOMO — ${pfBlueprint.title} (${pfBlueprint.board})`);
console.log(`Edital valido: ${validation.valid} | Chute c_i = ${cGuess} | Penalidade = -${pfBlueprint.penaltyFactor}`);
console.log('======================================================================\n');

// 2. Simula 4 perfis comportamentais distintos de um candidato estudando para a PF:
const simulatedAttempts: AttemptTelemetry[] = [
  // A) Língua Portuguesa: estudou há 5 dias, acertou rápido e seguro, mas a curva de Ebbinghaus já desgastou!
  {
    questionId: 'q-pt-1',
    blueprintId: pfBlueprint.id,
    subjectId: 'pf-portugues',
    topic: 'Sintaxe, Pontuação e Crase',
    keywords: ['Crase facultativa', 'Pronome relativo'],
    difficultyB: 0.4,
    discriminationA: 1.3,
    guessingC: cGuess,
    wordCount: 38,
    timeSpentSeconds: 22,
    optionSwitches: 0,
    selectedOptionIds: ['C'],
    isCorrect: true,
    timestamp: NOW - 5 * MS_PER_DAY,
  },
  // B) Direito Constitucional/Adm: acertou hoje, MAS trocou de opção 2x e demorou muito (Domínio Frágil / Chute!)
  {
    questionId: 'q-const-1',
    blueprintId: pfBlueprint.id,
    subjectId: 'pf-direito-const-adm',
    topic: 'Segurança Pública e Atribuições da PF',
    keywords: ['Art. 144 CF', 'Polícia Judiciária da União'],
    difficultyB: 0.6,
    discriminationA: 1.2,
    guessingC: cGuess,
    wordCount: 40,
    timeSpentSeconds: 52,
    optionSwitches: 2,
    selectedOptionIds: ['E'],
    isCorrect: true,
    timestamp: NOW - 0.1 * MS_PER_DAY,
  },
  // C) TI (peso 30%): errou 2 questões hoje após gastar muito tempo (Lacuna Conceitual Real!)
  {
    questionId: 'q-ti-1',
    blueprintId: pfBlueprint.id,
    subjectId: 'pf-ti',
    topic: 'Segurança da Informação, Criptografia e Malwares',
    keywords: ['TLS 1.3', 'Assinatura Digital RSA'],
    difficultyB: 0.2,
    discriminationA: 1.4,
    guessingC: cGuess,
    wordCount: 35,
    timeSpentSeconds: 48,
    optionSwitches: 1,
    selectedOptionIds: ['C'],
    isCorrect: false,
    timestamp: NOW - 0.05 * MS_PER_DAY,
  },
  {
    questionId: 'q-ti-2',
    blueprintId: pfBlueprint.id,
    subjectId: 'pf-ti',
    topic: 'Segurança da Informação, Criptografia e Malwares',
    keywords: ['Ransomware', 'Hash SHA-256'],
    difficultyB: -0.3,
    discriminationA: 1.3,
    guessingC: cGuess,
    wordCount: 30,
    timeSpentSeconds: 44,
    optionSwitches: 2,
    selectedOptionIds: ['E'],
    isCorrect: false,
    timestamp: NOW - 0.02 * MS_PER_DAY,
  },
  // D) Direito Penal/Proc. Penal: deixou em branco para não perder 1 ponto líquido no Cebraspe
  {
    questionId: 'q-penal-1',
    blueprintId: pfBlueprint.id,
    subjectId: 'pf-direito-penal-proc',
    topic: 'Inquérito Policial e Provas no Processo Penal',
    keywords: ['Cadeia de Custódia', 'Súmula Vinculante 14'],
    difficultyB: 0.5,
    discriminationA: 1.2,
    guessingC: cGuess,
    wordCount: 42,
    timeSpentSeconds: 31,
    optionSwitches: 1,
    selectedOptionIds: [],
    isCorrect: null,
    timestamp: NOW - 0.01 * MS_PER_DAY,
  },
  // E) RLM e Contabilidade: 0 questões respondidas ainda (Incerteza máxima sigma_0 = 1.50!)
];

// Persiste via StorageAdapter (usando fallback em memória no Node)
StorageAdapter.clearAll();
StorageAdapter.setActiveBlueprint(pfBlueprint.id);
const snapshot = StorageAdapter.recordAttempts(simulatedAttempts);

// 3. Calcula Pontuação Líquida Oficial estilo Cebraspe (certas - erradas)
const score = computeOfficialExamScore(pfBlueprint, snapshot.attempts);
console.log('--- [1] APURACAO CEBRASPE (1 ERRADA ANULA 1 CERTA) ---');
console.log(
  `Certas: ${score.correctCount} | Erradas: ${score.wrongCount} (penalidade -${score.penaltyAppliedPoints}) | Em Branco: ${score.blankCount}`
);
console.log(
  `Pontos Liquidos: ${score.netRawPoints}/${score.totalQuestions} => Nota Projetada na Regua PF: ${score.scaledScore}/120 (Corte: ${score.passingScore})\n`
);

// 4. Roda o Motor Matemático Autônomo (S_k + Omega_k + Planejamento do Próximo Lote de 6 questões)
const decision = evaluateCognitiveProfileAndPlanBatch(pfBlueprint, snapshot.attempts, 6, NOW);

console.log('--- [2] PESOS AUTO-ADAPTADOS PELO MOTOR ---');
console.log(`Perfil Ativo: ${decision.weightsUsed.adaptationProfile}`);
console.log(
  `w1(Edital)=${decision.weightsUsed.w1Syllabus} | w2(Lacuna)=${decision.weightsUsed.w2ProficiencyGap} | w3(Erro)=${decision.weightsUsed.w3ErrorRecurrence} | w4(Esquecimento)=${decision.weightsUsed.w4ForgettingCurve} | w5(Incerteza)=${decision.weightsUsed.w5EpistemicUncertainty}\n`
);

console.log('--- [3] RANKING COGNITIVO DAS DISCIPLINAS (ORDENADO POR PRIORIDADE OMEGA_K) ---');
for (const s of decision.subjectStates) {
  console.log(
    `[Omega=${s.priorityOmega.toFixed(3)}] ${s.subjectName} (Peso ${Math.round(s.syllabusWeightP * 100)}%)`
  );
  console.log(
    `   -> Nivel Alvo: ${s.recommendedLevel.toUpperCase()} (b=${s.targetDifficultyB}) | Diretiva: ${s.pedagogicalDirective}`
  );
  console.log(`   -> ${s.explainableDiagnosisPtBr}\n`);
}

console.log('--- [4] PROXIMO LOTE DE 6 QUESTOES DECIDIDO SOZINHO PARA O STREAMING AI ---');
for (const slot of decision.nextBatchPlan) {
  console.log(
    `* ${slot.questionCount}x [${slot.subjectName}] -> Topico: "${slot.topic}" | Nivel: ${slot.recommendedLevel} (b=${slot.targetDifficultyB}) | Acao: ${slot.pedagogicalDirective} | Foco: [${slot.weakKeywordsToTarget.join(', ') || 'Sondagem Geral'}]`
  );
}
