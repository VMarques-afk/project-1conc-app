import { type ExamBlueprint, getGuessingParameterC } from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';
import { CANDIDATE_GEMINI_MODELS } from './aiStreamingOrchestrator.ts';
import { invokeGeminiSecure } from './geminiGatewayClient.ts';

export type EssaySubmissionModality = 'handwritten' | 'typed';

export interface EssayTopicProposal {
  title: string;
  motivatingContext: string;
  commandPrompts: string[]; // Aspectos obrigatórios (padrão estudo de caso Cebraspe / dissertativo FGV)
  targetSubjectId: string;
  targetTopic: string;
  minLines: number;
  maxLines: number;
}

export interface HandwritingTranscriptionResult {
  transcribedText: string;
  estimatedLineCount: number;
  legibilityScore: number; // [0, 1] qualidade física da caligrafia e nitidez da foto
  uncertaintySigmaOcr: number; // sigma_OCR in [0, 1]: índice de incerteza epistêmica da leitura óptica
  uncertainWords: string[]; // Palavras duvidosas destacadas para conferência obrigatória do candidato
  isLegibleForGrading: boolean; // false se legibilityScore < 0.35
  inspectorNotesPtBr: string;
  modelUsed: string;
}

export interface EssayCriterionScore {
  criterionName: string;
  score: number;
  maxScore: number;
  feedbackPtBr: string;
}

export interface DetectedCognitiveGap {
  subjectId: string; // ID real de disciplina do ExamBlueprint (ex.: 'pf-portugues' ou 'pf-direito-penal-proc')
  topic: string;
  keywords: string[];
  descriptionPtBr: string;
}

export interface EssayEvaluationReport {
  contentMacroScore: number;
  grammarPenaltyDiscount: number; // Desconto microestrutural proporcional às linhas (estilo Cebraspe)
  finalScore: number;
  maxScore: number;
  uncertaintySigmaGrade: number; // Margem de incerteza psicométrica da correção (ex.: ±1.4 pts)
  criteriaBreakdown: EssayCriterionScore[];
  grammarIssues: string[];
  detectedGaps: DetectedCognitiveGap[];
  overallSynthesisPtBr: string;
  modelUsed: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

async function callGeminiJson(
  apiKey: string,
  parts: Array<Record<string, unknown>>,
  timeoutMs: number = 28000
): Promise<{ parsed: unknown; modelUsed: string }> {
  const { rawResponseData, modelUsed } = await invokeGeminiSecure({
    parts,
    models: CANDIDATE_GEMINI_MODELS,
    temperature: 0.4,
    responseMimeType: 'application/json',
    timeoutMs,
    fallbackApiKey: apiKey.trim(),
  });

  const data = rawResponseData as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  return { parsed: JSON.parse(cleaned), modelUsed };
}

/**
 * Etapa A — Gera proposta inédita de prova discursiva ancorada nas disciplinas de maior urgência do edital.
 */
export async function generateEssayProposal(
  apiKey: string,
  blueprint: ExamBlueprint,
  prioritySubjectId?: string
): Promise<EssayTopicProposal> {
  const nonLangSubjects = blueprint.subjects.filter(
    (s) => !s.name.toLowerCase().includes('portugu')
  );
  const chosenSubject =
    blueprint.subjects.find((s) => s.id === prioritySubjectId) ||
    nonLangSubjects[0] ||
    blueprint.subjects[0];

  const chosenTopic =
    chosenSubject.syllabusTopics[
      Math.floor(Math.random() * chosenSubject.syllabusTopics.length)
    ] || chosenSubject.name;

  const prompt = `Você é da comissão examinadora da banca "${blueprint.board}" para o concurso "${blueprint.title}".
Elabore UMA proposta inédita de Prova Discursiva (máximo 30 linhas) conectada à disciplina "${chosenSubject.name}" e ao tópico "${chosenTopic}".
No estilo real da banca ${blueprint.board} (ex.: se Cebraspe, texto motivador curto seguido de 3 quesitos objetivos a), b), c) com pesos explícitos).

Retorne ESTRITAMENTE este JSON:
{
  "title": "Título sintético do tema",
  "motivatingContext": "Situação-problema ou texto motivador curto (2 a 4 frases)...",
  "commandPrompts": [
    "a) Primeiro aspecto obrigatório a desenvolver [valor: X pontos]",
    "b) Segundo aspecto obrigatório [valor: Y pontos]",
    "c) Terceiro aspecto obrigatório [valor: Z pontos]"
  ],
  "minLines": 15,
  "maxLines": 30
}`;

  const { parsed } = await callGeminiJson(apiKey, [{ text: prompt }]);
  const raw = parsed as Partial<EssayTopicProposal>;

  return {
    title: String(raw.title || `Tema Discursivo: ${chosenTopic}`).trim(),
    motivatingContext: String(
      raw.motivatingContext ||
        `Redija texto dissertativo acerca de ${chosenTopic} aplicado às atribuições de ${blueprint.title}.`
    ).trim(),
    commandPrompts:
      Array.isArray(raw.commandPrompts) && raw.commandPrompts.length > 0
        ? raw.commandPrompts.map((c) => String(c).trim())
        : [`Desenvolva tecnicamente o tema "${chosenTopic}" sob a ótica da banca ${blueprint.board}.`],
    targetSubjectId: chosenSubject.id,
    targetTopic: chosenTopic,
    minLines: typeof raw.minLines === 'number' ? raw.minLines : 15,
    maxLines: typeof raw.maxLines === 'number' ? raw.maxLines : 30,
  };
}

/**
 * Etapa B & C — Visão Multimodal: verifica legibilidade física, calcula incerteza sigma_OCR
 * e transcreve fielmente a folha manuscrita (sem corrigir erros ortográficos do aluno!) para conferência.
 */
export async function transcribeHandwrittenEssayImage(
  apiKey: string,
  base64DataWithoutPrefix: string,
  mimeType: string
): Promise<HandwritingTranscriptionResult> {
  const visionPrompt = `Você é um perito transcritor óptico de folhas de redação manuscrita de concursos públicos.
REGRAS DE HONESTIDADE EPISTÊMICA:
1. Transcreva EXATAMENTE o que está escrito à mão na imagem, preservando quebras de parágrafo e mantendo eventuais erros ortográficos ou de acentuação cometidos pelo candidato (NÃO corrija a gramática do candidato na transcrição!).
2. Onde uma palavra estiver borrada, rasurada ou ambígua, marque-a no texto entre colchetes de dúvida como [?palavra?] e inclua na lista "uncertainWords". Ignore palavras riscadas/anuladas com traço simples pelo aluno.
3. Meça honestamente:
   - "legibilityScore" de 0.0 (ilegível/foto escura) a 1.0 (caligrafia limpa e nítida);
   - "uncertaintySigmaOcr" de 0.0 (certeza total na leitura) a 1.0 (altíssima incerteza óptica).

Retorne ESTRITAMENTE este JSON:
{
  "transcribedText": "Transcrição fiel linha/parágrafo...",
  "estimatedLineCount": 24,
  "legibilityScore": 0.86,
  "uncertaintySigmaOcr": 0.14,
  "uncertainWords": ["palavraDuvidosa1"],
  "inspectorNotesPtBr": "Caligrafia cursiva legível; leve dúvida na linha 8 devido à sombra."
}`;

  const { parsed, modelUsed } = await callGeminiJson(
    apiKey,
    [
      { text: visionPrompt },
      {
        inlineData: {
          mimeType,
          data: base64DataWithoutPrefix,
        },
      },
    ],
    35000
  );

  const raw = parsed as Partial<HandwritingTranscriptionResult>;
  const legibility = Number(
    clamp(typeof raw.legibilityScore === 'number' ? raw.legibilityScore : 0.75, 0, 1).toFixed(2)
  );
  const sigmaOcr = Number(
    clamp(
      typeof raw.uncertaintySigmaOcr === 'number' ? raw.uncertaintySigmaOcr : 1 - legibility,
      0,
      1
    ).toFixed(2)
  );
  const text = String(raw.transcribedText || '').trim();
  const estLines =
    typeof raw.estimatedLineCount === 'number' && raw.estimatedLineCount > 0
      ? Math.round(raw.estimatedLineCount)
      : Math.max(1, Math.ceil(text.length / 65));

  return {
    transcribedText: text,
    estimatedLineCount: estLines,
    legibilityScore: legibility,
    uncertaintySigmaOcr: sigmaOcr,
    uncertainWords: Array.isArray(raw.uncertainWords)
      ? raw.uncertainWords.map((w) => String(w).trim()).slice(0, 15)
      : [],
    isLegibleForGrading: legibility >= 0.35 && text.length >= 20,
    inspectorNotesPtBr:
      String(raw.inspectorNotesPtBr || '').trim() ||
      'Verifique atentamente a transcrição antes de enviar para correção da banca.',
    modelUsed,
  };
}

/**
 * Etapa D — Avaliação Discursiva por Rubrica Oficial da Banca + Extração de Lacunas para o Vetor S_k.
 */
export async function evaluateConfirmedEssay(
  apiKey: string,
  blueprint: ExamBlueprint,
  proposal: EssayTopicProposal,
  confirmedText: string,
  estimatedLineCount: number,
  priorSigmaOcr: number = 0.0,
  modality: EssaySubmissionModality = 'handwritten'
): Promise<EssayEvaluationReport> {
  const maxEssayScale = blueprint.board.toLowerCase().includes('cebraspe') ? 20 : 100;
  const rubricList =
    blueprint.essayRubric && blueprint.essayRubric.length > 0
      ? blueprint.essayRubric
      : [
          'Apresentação e estrutura textual',
          'Desenvolvimento técnico do tema e dos quesitos',
          'Domínio da modalidade escrita formal da Língua Portuguesa',
        ];

  const validSubjectsSpec = blueprint.subjects
    .map((s) => `${s.id} ("${s.name}") -> tópicos: [${s.syllabusTopics.join('; ')}]`)
    .join('\n');

  const modalityContext =
    modality === 'typed'
      ? 'MODALIDADE DIGITADA NO COMPUTADOR (σ_OCR = 0.00): avalie estruturação paragrafal, respeito aos limites de linhas equivalentes, domínio técnico-jurídico dos quesitos e rigor gramatical/ortográfico integral.'
      : 'MODALIDADE MANUSCRITA EM FOLHA FÍSICA (TRANSCRITA VIA OCR): avalie apresentação/estruturação, domínio técnico-jurídico dos quesitos e rigor gramatical proporcional às linhas.';

  const prompt = `Você é corretor oficial de prova discursiva da banca "${blueprint.board}" (${blueprint.title}).
Escala máxima desta redação: ${maxEssayScale} pontos. Linhas efetivas contabilizadas: ${estimatedLineCount} (faixa exigida: ${proposal.minLines} a ${proposal.maxLines} linhas).
${modalityContext}

PROPOSTA APLICADA:
Título: ${proposal.title}
Contexto: ${proposal.motivatingContext}
Quesitos:
${proposal.commandPrompts.join('\n')}

RUBRICA OFICIAL DO EDITAL:
${rubricList.map((r, i) => `${i + 1}. ${r}`).join('\n')}

DISCIPLINAS DO EDITAL (para mapear lacunas detectadas no texto e retroalimentar o motor adaptativo):
${validSubjectsSpec}

TEXTO TRANSCRITO E CONFERIDO PELO CANDIDATO:
"""
${confirmedText}
"""

Avalie com rigor real da banca ${blueprint.board} (incluindo desconto gramatical proporcional às linhas escritas quando aplicável) e retorne ESTRITAMENTE este JSON:
{
  "contentMacroScore": 17.5,
  "grammarPenaltyDiscount": 1.2,
  "finalScore": 16.3,
  "uncertaintySigmaGrade": 0.9,
  "criteriaBreakdown": [
    {"criterionName": "Nome do critério da rubrica", "score": 8.5, "maxScore": 10.0, "feedbackPtBr": "Análise objetiva..."}
  ],
  "grammarIssues": ["Linha/trecho X: desvio de regência verbal ou crase..."],
  "detectedGaps": [
    {
      "subjectId": "id_valido_da_lista_acima",
      "topic": "Tópico correspondente da disciplina",
      "keywords": ["Conceito ou regra falha"],
      "descriptionPtBr": "O que faltou dominar no texto"
    }
  ],
  "overallSynthesisPtBr": "Parecer final do examinador..."
}`;

  const { parsed, modelUsed } = await callGeminiJson(apiKey, [{ text: prompt }], 32000);
  const raw = parsed as Partial<EssayEvaluationReport>;

  const macro = clamp(
    typeof raw.contentMacroScore === 'number' ? raw.contentMacroScore : maxEssayScale * 0.6,
    0,
    maxEssayScale
  );
  const discount = clamp(
    typeof raw.grammarPenaltyDiscount === 'number' ? raw.grammarPenaltyDiscount : 0,
    0,
    macro
  );
  const finalScore = Number(
    clamp(
      typeof raw.finalScore === 'number' ? raw.finalScore : macro - discount,
      0,
      maxEssayScale
    ).toFixed(2)
  );

  // Propaga eventual incerteza residual da leitura óptica para a incerteza final da nota
  const baseGradeSigma =
    typeof raw.uncertaintySigmaGrade === 'number'
      ? raw.uncertaintySigmaGrade
      : maxEssayScale * 0.05;
  const propagatedSigma = Number(
    clamp(baseGradeSigma + priorSigmaOcr * (maxEssayScale * 0.06), 0.2, maxEssayScale * 0.25).toFixed(
      2
    )
  );

  const validIds = new Set(blueprint.subjects.map((s) => s.id));
  const gaps: DetectedCognitiveGap[] = Array.isArray(raw.detectedGaps)
    ? raw.detectedGaps
        .filter((g) => g && typeof g.subjectId === 'string' && validIds.has(g.subjectId))
        .map((g) => ({
          subjectId: g.subjectId,
          topic: String(g.topic || proposal.targetTopic).trim(),
          keywords: Array.isArray(g.keywords)
            ? g.keywords.map((k) => String(k).trim()).slice(0, 4)
            : ['Redação Discursiva'],
          descriptionPtBr: String(g.descriptionPtBr || '').trim(),
        }))
    : [];

  return {
    contentMacroScore: Number(macro.toFixed(2)),
    grammarPenaltyDiscount: Number(discount.toFixed(2)),
    finalScore,
    maxScore: maxEssayScale,
    uncertaintySigmaGrade: propagatedSigma,
    criteriaBreakdown: Array.isArray(raw.criteriaBreakdown) ? raw.criteriaBreakdown : [],
    grammarIssues: Array.isArray(raw.grammarIssues)
      ? raw.grammarIssues.map((g) => String(g).trim())
      : [],
    detectedGaps: gaps,
    overallSynthesisPtBr:
      String(raw.overallSynthesisPtBr || '').trim() ||
      'Avaliação concluída segundo os critérios da banca.',
    modelUsed,
  };
}

/**
 * Converte as falhas gramaticais e conceituais detectadas na Redação em registros enxutos
 * de AttemptTelemetry, retroalimentando automaticamente o Vetor S_k (Módulo 2) e os Cards SRS (Módulo 6)!
 */
export function convertEssayEvaluationToTelemetry(
  blueprint: ExamBlueprint,
  proposal: EssayTopicProposal,
  report: EssayEvaluationReport
): AttemptTelemetry[] {
  const now = Date.now();
  const guessingC = getGuessingParameterC(blueprint.questionFormat);
  const telemetryBatch: AttemptTelemetry[] = [];

  // 1. Cada lacuna real encontrada na redação injeta um sinal de reforço (isCorrect: false) na respectiva matéria
  report.detectedGaps.forEach((gap, idx) => {
    telemetryBatch.push({
      questionId: `essay-gap-${now}-${idx}`,
      blueprintId: blueprint.id,
      subjectId: gap.subjectId,
      topic: gap.topic,
      keywords: gap.keywords.length > 0 ? gap.keywords : [gap.topic],
      difficultyB: 0.5,
      discriminationA: 1.35,
      guessingC,
      wordCount: 80,
      timeSpentSeconds: 95, // Lacuna conceitual discursiva (tau > 1.4 => aciona reconstrução/revisão)
      optionSwitches: 1,
      selectedOptionIds: ['ESSAY_GAP'],
      isCorrect: false,
      timestamp: now,
    });
  });

  // 2. Se o aluno alcançou >= 75% da nota máxima sem lacunas na matéria-tema, registra domínio positivo!
  const scoreRatio = report.maxScore > 0 ? report.finalScore / report.maxScore : 0;
  const hasThemeGap = report.detectedGaps.some((g) => g.subjectId === proposal.targetSubjectId);

  if (scoreRatio >= 0.75 && !hasThemeGap) {
    telemetryBatch.push({
      questionId: `essay-mastery-${now}`,
      blueprintId: blueprint.id,
      subjectId: proposal.targetSubjectId,
      topic: proposal.targetTopic,
      keywords: [proposal.title],
      difficultyB: 0.75,
      discriminationA: 1.4,
      guessingC,
      wordCount: 90,
      timeSpentSeconds: 40, // Acerto sólido e fluido
      optionSwitches: 0,
      selectedOptionIds: ['ESSAY_OK'],
      isCorrect: true,
      timestamp: now,
    });
  }

  return telemetryBatch;
}
