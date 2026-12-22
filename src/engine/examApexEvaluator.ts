import type { QuestionFormat } from '../types/examBlueprint.ts';
import type { QuestionItem } from '../types/telemetry.ts';

export const GOLDEN_APEX_THRESHOLD = 88.0;

export interface BoardStatisticalDna {
  boardSlug: string;
  boardDisplayName: string;
  questionFormat: QuestionFormat;
  avgStatementWords: number; // mu_{L,B} extraído das provas reais passadas
  stdStatementWords: number; // sigma_{L,B} extraído das provas reais passadas
  classicTrapPatterns: string[];
}

export interface ApexFidelityEvaluation {
  lengthZScore: number; // Z_L = (L_enunc - mu_L) / sigma_L
  lengthAlignmentScore: number; // 0..100 via Gaussiana exp(-0.28 * Z_L^2)
  styleAlignmentScore: number; // 0..100 aderência estrutural à banca
  distractorQualityScore: number; // 0..100 simetria psicométrica (sem pista de tamanho)
  legalPrecisionScore: number; // 0..100 densidade técnica/normativa nas 3 camadas
  fidelityApexScore: number; // Nota composta final Phi_apice in [0, 100]
  isGoldenApex: boolean; // true quando Phi_apice >= 88.0
  critiqueNotes: string[];
}

const DEFAULT_DNA_BY_FORMAT: Record<QuestionFormat, BoardStatisticalDna> = {
  true_false_penalty: {
    boardSlug: 'cebraspe',
    boardDisplayName: 'Cebraspe',
    questionFormat: 'true_false_penalty',
    avgStatementWords: 34,
    stdStatementWords: 12,
    classicTrapPatterns: ['Inversão regra/exceção', 'Troca de competência'],
  },
  multiple_choice_5: {
    boardSlug: 'fgv',
    boardDisplayName: 'FGV',
    questionFormat: 'multiple_choice_5',
    avgStatementWords: 64,
    stdStatementWords: 20,
    classicTrapPatterns: ['Caso concreto com subsunção normativa'],
  },
  multiple_choice_4: {
    boardSlug: 'aws',
    boardDisplayName: 'Pearson VUE / AWS',
    questionFormat: 'multiple_choice_4',
    avgStatementWords: 36,
    stdStatementWords: 13,
    classicTrapPatterns: ['Distrator real que viola requisito de custo/escala'],
  },
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function countWordsClean(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/**
 * Juiz Matemático de Fidelidade ("Ápice de Prova"):
 * Compara determinística e explicavelmente cada questão gerada pela IA contra o DNA
 * estatístico e estilístico extraído das provas reais passadas da banca examinadora:
 *
 *   Phi_apice = 0.25 * S_extensao + 0.30 * S_estilo + 0.25 * S_distratores + 0.20 * S_fundamentacao
 */
export function evaluateQuestionApexFidelity(
  question: QuestionItem,
  format: QuestionFormat,
  boardDna?: BoardStatisticalDna | null
): ApexFidelityEvaluation {
  const dna = boardDna || DEFAULT_DNA_BY_FORMAT[format];
  const critiqueNotes: string[] = [];

  // 1. Aderência Estatística de Extensão (S_extensao via curva Gaussiana sobre Z-Score)
  const stmtWords = countWordsClean(question.statement);
  const safeStd = Math.max(6, dna.stdStatementWords);
  const zL = Number(((stmtWords - dna.avgStatementWords) / safeStd).toFixed(3));
  const lengthAlignmentScore = Number(
    (100 * Math.exp(-0.28 * zL * zL)).toFixed(2)
  );

  if (Math.abs(zL) > 1.8) {
    critiqueNotes.push(
      `Extensão fora da curva real da banca (${stmtWords} palavras vs média ${dna.avgStatementWords}, Z=${zL}).`
    );
  }

  // 2. Aderência Estrutural & Linguística à Banca (S_estilo)
  let styleScore = 100;
  const stmtTrimmed = question.statement.trim();
  const stmtLower = stmtTrimmed.toLowerCase();

  // Penaliza muletas artificiais típicas de LLM genérico
  const aiCliches = [
    'como sabemos',
    'em resumo',
    'é importante notar que',
    'neste sentido, podemos afirmar que a alternativa',
  ];
  for (const cliche of aiCliches) {
    if (stmtLower.includes(cliche)) {
      styleScore -= 18;
      critiqueNotes.push(`Muleta artificial de IA detectada ("${cliche}").`);
    }
  }

  if (format === 'true_false_penalty') {
    // No Cebraspe, o item DEVE ser uma assertiva declarativa, nunca uma pergunta com '?'
    if (stmtTrimmed.endsWith('?')) {
      styleScore -= 45;
      critiqueNotes.push(
        'Violação grave Cebraspe: item Certo/Errado formulado como pergunta interrogativa.'
      );
    }
    if (
      stmtLower.includes('assinale a opção') ||
      stmtLower.includes('qual das alternativas')
    ) {
      styleScore -= 45;
      critiqueNotes.push('Comando de múltipla escolha vazou em item Certo/Errado.');
    }
    if (question.options.length !== 2) {
      styleScore -= 40;
      critiqueNotes.push('Item Certo/Errado não possui exatamente 2 opções (C/E).');
    }
  } else {
    const expectedOptCount = format === 'multiple_choice_5' ? 5 : 4;
    if (question.options.length !== expectedOptCount) {
      styleScore -= 35;
      critiqueNotes.push(
        `Quantidade incorreta de opções (${question.options.length} em vez de ${expectedOptCount}).`
      );
    }
    const bannedMetaOptions = question.options.some((o) =>
      /todas as (?:alternativas|anteriores)|nenhuma das (?:alternativas|anteriores)/i.test(
        o.text
      )
    );
    if (bannedMetaOptions) {
      styleScore -= 30;
      critiqueNotes.push(
        'Uso de meta-alternativa amadora ("todas/nenhuma das anteriores") banida pelas bancas modernas.'
      );
    }
  }
  const styleAlignmentScore = Number(clamp(styleScore, 0, 100).toFixed(2));

  // 3. Simetria Psicométrica dos Distratores & Anti-Pista de Tamanho (S_distratores)
  let distractorScore = 100;
  const wrongOptionIds = question.options
    .map((o) => o.id)
    .filter((id) => !question.correctOptionIds.includes(id));

  const explainedWrongCount = wrongOptionIds.filter(
    (id) => (question.feedback.distractorExplanations[id] || '').trim().length >= 12
  ).length;

  if (wrongOptionIds.length > 0) {
    const coverageRatio = explainedWrongCount / wrongOptionIds.length;
    if (coverageRatio < 1) {
      distractorScore -= Math.round((1 - coverageRatio) * 35);
      critiqueNotes.push('Falta explicação técnica detalhada para um ou mais distratores.');
    }
  }

  if (format !== 'true_false_penalty' && question.options.length >= 4) {
    const rightOpts = question.options.filter((o) =>
      question.correctOptionIds.includes(o.id)
    );
    const wrongOpts = question.options.filter(
      (o) => !question.correctOptionIds.includes(o.id)
    );

    const avgRightWords =
      rightOpts.reduce((acc, o) => acc + countWordsClean(o.text), 0) /
      Math.max(1, rightOpts.length);
    const avgWrongWords =
      wrongOpts.reduce((acc, o) => acc + countWordsClean(o.text), 0) /
      Math.max(1, wrongOpts.length);

    const lengthAsymmetry =
      Math.abs(avgRightWords - avgWrongWords) / Math.max(5, avgWrongWords);

    // Se o gabarito for >45% mais longo que os distratores, entrega "pista visual" ao chutador!
    if (lengthAsymmetry > 0.45) {
      const penalty = Math.min(40, Math.round((lengthAsymmetry - 0.35) * 55));
      distractorScore -= penalty;
      critiqueNotes.push(
        `Assimetria de comprimento nos distratores (gabarito ~${avgRightWords.toFixed(1)} palavras vs distratores ~${avgWrongWords.toFixed(1)}).`
      );
    }
  }
  const distractorQualityScore = Number(clamp(distractorScore, 0, 100).toFixed(2));

  // 4. Densidade de Fundamentação Normativa/Técnica nas 3 Camadas (S_fundamentacao)
  let legalScore = 100;
  const reinfWords = countWordsClean(question.feedback.successReinforcement);
  const trapWords = countWordsClean(question.feedback.trapExplanation);

  if (reinfWords < 10) {
    legalScore -= 30;
    critiqueNotes.push('Fundamentação do gabarito excessivamente superficial (<10 palavras).');
  }
  if (trapWords < 8) {
    legalScore -= 20;
    critiqueNotes.push('Explicação da pegadinha da banca muito curta (<8 palavras).');
  }
  if (!question.keywords || question.keywords.length < 2) {
    legalScore -= 15;
    critiqueNotes.push('Poucos descritores/keywords extraídos para rastreio no índice SRS.');
  }
  const legalPrecisionScore = Number(clamp(legalScore, 0, 100).toFixed(2));

  // Nota Composta Final Phi_apice
  const fidelityApexScore = Number(
    (
      0.25 * lengthAlignmentScore +
      0.30 * styleAlignmentScore +
      0.25 * distractorQualityScore +
      0.20 * legalPrecisionScore
    ).toFixed(2)
  );

  const isGoldenApex = fidelityApexScore >= GOLDEN_APEX_THRESHOLD;
  if (isGoldenApex && critiqueNotes.length === 0) {
    critiqueNotes.push(
      `Padrão Ápice atingido (${fidelityApexScore}/100): calibrado com o DNA estatístico real da banca ${dna.boardDisplayName}.`
    );
  }

  return {
    lengthZScore: zL,
    lengthAlignmentScore,
    styleAlignmentScore,
    distractorQualityScore,
    legalPrecisionScore,
    fidelityApexScore,
    isGoldenApex,
    critiqueNotes,
  };
}
