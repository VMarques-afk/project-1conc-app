import type { ExamBlueprint, QuestionFormat } from '../types/examBlueprint.ts';
import type {
  KnowledgeLevel,
  QuestionItem,
  QuestionOption,
} from '../types/telemetry.ts';
import type {
  PedagogicalDirective,
  PlannedBatchSlot,
} from '../engine/decisionEngine.ts';
import { difficultyBToLevel } from '../engine/irtEstimator.ts';
import { evaluateQuestionApexFidelity } from '../engine/examApexEvaluator.ts';
import { KnowledgeRepository } from './knowledgeRepository.ts';
import { invokeGeminiSecure } from './geminiGatewayClient.ts';

// Modelos ativos atuais do Google AI Studio (com fallback rápido automático)
export const CANDIDATE_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3-flash',
  'gemini-3.8-flash-lite',
] as const;

export interface RequestAdaptiveBatchParams {
  apiKey: string;
  blueprint: ExamBlueprint;
  plannedSlots: PlannedBatchSlot[];
  antiRepetitionPool: QuestionItem[]; // Histórico recente para bloqueio de duplicidade
}

export interface GeneratedBatchResponse {
  questions: QuestionItem[];
  modelUsed: string;
}

interface RawAiOption {
  id?: string;
  text?: string;
}

interface RawAiQuestion {
  subjectId?: string;
  topic?: string;
  level?: string;
  difficultyB?: number;
  discriminationA?: number;
  statement?: string;
  options?: RawAiOption[];
  correctOptionIds?: string[];
  keywords?: string[];
  successReinforcement?: string;
  distractorExplanations?: Record<string, string>;
  trapExplanation?: string;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function translateDirectiveToInstruction(directive: PedagogicalDirective): string {
  switch (directive) {
    case 'rebuild_foundations':
      return 'RECONSTRUÇÃO DE BASE: o candidato apresentou lacuna conceitual. Cobre o conceito nuclear de forma clara e direta, sem dupla negação, consolidando os fundamentos.';
    case 'reinforce_distractors':
      return 'REFORÇO CONTRA HESITAÇÃO: o candidato acertou hesitando muito. Crie contraste fino entre institutos/conceitos parecidos para eliminar dúvida entre opções vizinhas.';
    case 'train_literal_traps':
      return 'TREINO DE ATENÇÃO E PEGADINHA: o candidato errou por leitura apressada. Explore exceções legais/técnicas sutis, prazos, competências ou termos restritivos ("salvo", "exclusivamente", "vedado").';
    case 'spaced_memory_refresh':
      return 'REATIVAÇÃO ESPAÇADA (EBBINGHAUS): a retenção caiu pelo tempo sem estudo. Crie uma situação prática inédita cobrando os pontos mais clássicos deste tópico.';
    case 'advance_complexity':
      return 'ELEVAÇÃO DE COMPLEXIDADE: domínio sólido confirmado. Elabore item situacional exigindo raciocínio multi-etapa ou jurisprudência/arquitetura avançada.';
    case 'explore_initial_baseline':
    default:
      return 'SONDAGEM CALIBRADA: elabore questão representativa do padrão real da banca para medir com alta discriminação a proficiência atual.';
  }
}

function buildFormatRules(format: QuestionFormat, board: string): string {
  if (format === 'true_false_penalty') {
    return `FORMATO OBRIGATÓRIO — ASSERTIVA CERTO/ERRADO (${board}):
- O campo "statement" deve ser uma afirmação objetiva (direta ou precedida por breve caso hipotético de 1 a 2 frases) para julgamento em CERTO ou ERRADO.
- Equilibre aproximadamente 50% de gabaritos ["C"] (Certo) e 50% ["E"] (Errado).
- "options" DEVE ser exatamente: [{"id": "C", "text": "Certo"}, {"id": "E", "text": "Errado"}].
- "correctOptionIds" DEVE ser ["C"] ou ["E"].
- Em "distractorExplanations", explique o erro da opção oposta (chave "E" se o gabarito for "C", ou chave "C" se o gabarito for "E").`;
  }

  const optionCount = format === 'multiple_choice_5' ? 5 : 4;
  const validIds = ['a', 'b', 'c', 'd', 'e'].slice(0, optionCount);

  return `FORMATO OBRIGATÓRIO — MÚLTIPLA ESCOLHA (${optionCount} alternativas: ${validIds.join(', ')}):
- Padrão real da banca ${board}: enunciados objetivos variando entre perguntas diretas (15-30 palavras) e casos práticos enxutos (2-4 frases).
- "options" DEVE conter exatamente ${optionCount} objetos com ids ${JSON.stringify(validIds)}.
- "correctOptionIds" DEVE conter o id correto (ex.: ["a"]).
- Todos os distratores devem ser verossímeis e tecnicamente plausíveis; preencha "distractorExplanations" para cada id incorreto.`;
}

/**
 * Índice compacto anti-repetição herdado do CLF-C02 Turbo:
 * Consome pouquíssimos tokens de entrada enviando apenas [keywords] + 48 caracteres iniciais.
 */
export function buildCompactAntiRepetitionIndex(
  pool: QuestionItem[],
  blueprintId: string,
  maxItems: number = 30
): string {
  const filtered = pool.filter((q) => q.blueprintId === blueprintId).slice(0, maxItems);
  if (filtered.length === 0) return 'Nenhuma questão anterior na sessão.';

  return filtered
    .map((q, idx) => {
      const kw = (q.keywords || []).slice(0, 2).join('/');
      const snippet = q.statement.replace(/\s+/g, ' ').slice(0, 48);
      return `${idx + 1}. [${kw}] ${snippet}...`;
    })
    .join('\n');
}

/**
 * Requisita um lote cirúrgico de questões ao Gemini obedecendo estritamente ao plano matemático Omega_k
 * e consultando opcionalmente o conector de Banco de Dados (KnowledgeRepository).
 */
export async function requestAdaptiveQuestionBatch({
  apiKey,
  blueprint,
  plannedSlots,
  antiRepetitionPool,
}: RequestAdaptiveBatchParams): Promise<GeneratedBatchResponse> {
  const cleanKey = apiKey.trim();

  const totalRequested = plannedSlots.reduce((acc, s) => acc + s.questionCount, 0);
  if (totalRequested <= 0) {
    throw new Error('O plano de lote não especificou questões para gerar.');
  }

  // Consulta assíncrona sob demanda às Seções 1, 2 e 3 do Supabase (DNA da Banca + Provas Reais + RAG Jurídico)
  const [boardDna, dbContexts] = await Promise.all([
    KnowledgeRepository.fetchBoardStatisticalDna(blueprint.board),
    Promise.all(
      plannedSlots.map((slot) =>
        KnowledgeRepository.fetchContextForSlot({
          blueprintId: blueprint.id,
          board: blueprint.board,
          subjectName: slot.subjectName,
          topic: slot.topic,
          keywords: slot.weakKeywordsToTarget,
          geminiApiKey: cleanKey,
        })
      )
    ),
  ]);

  const slotsSpecification = plannedSlots
    .map((slot, idx) => {
      const dbCtx = dbContexts[idx];
      const focusKw =
        slot.weakKeywordsToTarget.length > 0
          ? ` | Foco prioritário nos conceitos falhos: [${slot.weakKeywordsToTarget.join(', ')}]`
          : '';
      const grounding =
        dbCtx && dbCtx.excerpts.length > 0
          ? `\n  [Seção 3 - Base Normativa/Técnica Vigente]: ${dbCtx.excerpts.join(' | ')}`
          : '';
      const realExamAnchors =
        dbCtx && dbCtx.realExamExamples.length > 0
          ? `\n  [Seção 2 - Espelho de Provas Reais Passadas (${blueprint.board}) — iguale este nível de precisão, mas crie questão INÉDITA]: ${dbCtx.realExamExamples
              .map(
                (ex) =>
                  `(${ex.organ} ${ex.examYear}, Gab: ${ex.correctOptionIds.join(',')}, ${ex.wordCount} pal.): "${ex.statement}"`
              )
              .join(' // ')}`
          : '';

      return `- Gere ${slot.questionCount} questão(ões) com subjectId="${slot.subjectId}" (${slot.subjectName}), topic="${slot.topic}", dificuldade TRI b=${slot.targetDifficultyB} (nível "${slot.recommendedLevel}").
  Diretiva Pedagógica: ${translateDirectiveToInstruction(slot.pedagogicalDirective)}${focusKw}${grounding}${realExamAnchors}`;
    })
    .join('\n');

  const dnaInstruction = boardDna
    ? `\nCALIBRAÇÃO ESTATÍSTICA REAL DA BANCA ${boardDna.boardDisplayName.toUpperCase()} (ALVO ÁPICE >= 88/100):
- Tamanho médio real dos enunciados nas provas anteriores: ~${Math.round(boardDna.avgStatementWords)} palavras (±${Math.round(boardDna.stdStatementWords)}).
- Armadilhas autênticas recorrentes da banca: ${boardDna.classicTrapPatterns.slice(0, 3).join('; ')}.`
    : '';

  const forbiddenSnippets = buildCompactAntiRepetitionIndex(antiRepetitionPool, blueprint.id);
  const seed = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const prompt = `Você é um examinador titular sênior da banca "${blueprint.board}" elaborando itens inéditos para "${blueprint.title}".
Semente de entropia: ${seed}.
Gere EXATAMENTE ${totalRequested} questões em Português (Brasil) seguindo rigorosamente a distribuição calculada pelo Motor Matemático:

${slotsSpecification}
${dnaInstruction}

${buildFormatRules(blueprint.questionFormat, blueprint.board)}

PROIBIÇÃO ESTRITA DE REPETIÇÃO (não repita cenários nem abordagens abaixo):
${forbiddenSnippets}

Retorne ESTRITAMENTE um Array JSON válido (sem markdown \`\`\`), seguindo este schema por item:
[
  {
    "subjectId": "id_exato_da_disciplina",
    "topic": "Tópico exato solicitado",
    "level": "iniciante|intermediario|avancado|especialista",
    "difficultyB": 0.25,
    "discriminationA": 1.3,
    "statement": "Texto do enunciado ou assertiva...",
    "options": [{"id": "C", "text": "Certo"}, {"id": "E", "text": "Errado"}],
    "correctOptionIds": ["C"],
    "keywords": ["Conceito 1", "Artigo ou Serviço 2"],
    "successReinforcement": "Fundamentação técnica/jurídica objetiva do gabarito.",
    "distractorExplanations": {"E": "Motivo exato pelo qual esta opção é falsa."},
    "trapExplanation": "Explicação curta da pegadinha típica da banca ${blueprint.board} explorada aqui."
  }
]`;

  const { rawResponseData, modelUsed: usedModel } = await invokeGeminiSecure({
    parts: [{ text: prompt }],
    models: CANDIDATE_GEMINI_MODELS,
    temperature: 0.85,
    responseMimeType: 'application/json',
    timeoutMs: 25000,
    fallbackApiKey: cleanKey,
  });

  const candidateText =
    (
      rawResponseData as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }
    )?.candidates?.[0]?.content?.parts?.[0]?.text || '';

  const cleanedJson = candidateText
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const parsedList = JSON.parse(cleanedJson) as RawAiQuestion[];
  if (!Array.isArray(parsedList) || parsedList.length === 0) {
    throw new Error('A API Gemini retornou um lote vazio ou fora do formato Array.');
  }

  const validSubjectIds = new Set(blueprint.subjects.map((s) => s.id));
  const fallbackSlot = plannedSlots[0];
  const isTrueFalse = blueprint.questionFormat === 'true_false_penalty';

  const normalizedQuestions: QuestionItem[] = parsedList.map((raw, idx) => {
    const matchedSlot = plannedSlots[Math.min(idx, plannedSlots.length - 1)] || fallbackSlot;
    const subjectId =
      raw.subjectId && validSubjectIds.has(raw.subjectId)
        ? raw.subjectId
        : matchedSlot.subjectId;

    const difficultyB = Number(
      clamp(
        typeof raw.difficultyB === 'number' ? raw.difficultyB : matchedSlot.targetDifficultyB,
        -2.0,
        2.0
      ).toFixed(2)
    );
    const discriminationA = Number(
      clamp(typeof raw.discriminationA === 'number' ? raw.discriminationA : 1.25, 0.5, 2.2).toFixed(
        2
      )
    );

    const validLevels: KnowledgeLevel[] = [
      'iniciante',
      'intermediario',
      'avancado',
      'especialista',
    ];
    const level: KnowledgeLevel = validLevels.includes(raw.level as KnowledgeLevel)
      ? (raw.level as KnowledgeLevel)
      : difficultyBToLevel(difficultyB);

    let options: QuestionOption[];
    if (isTrueFalse) {
      // Mantém ordem canônica Certo -> Errado nas provas estilo Cebraspe
      options = [
        { id: 'C', text: 'Certo' },
        { id: 'E', text: 'Errado' },
      ];
    } else {
      const rawOpts = Array.isArray(raw.options) ? raw.options : [];
      const mappedOpts = rawOpts
        .filter((o) => o && typeof o.id === 'string' && typeof o.text === 'string')
        .map((o) => ({ id: String(o.id).trim(), text: String(o.text).trim() }));
      options = shuffleArray(mappedOpts);
    }

    const optionIdSet = new Set(options.map((o) => o.id));
    let correctOptionIds = (Array.isArray(raw.correctOptionIds) ? raw.correctOptionIds : [])
      .map((id) => String(id).trim())
      .filter((id) => optionIdSet.has(id));

    if (correctOptionIds.length === 0 && options.length > 0) {
      correctOptionIds = [options[0].id];
    }

    const statement = String(raw.statement || '').trim();
    const wordCount =
      countWords(statement) + options.reduce((acc, o) => acc + countWords(o.text), 0);

    const builtItem: QuestionItem = {
      id: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      blueprintId: blueprint.id,
      subjectId,
      topic: String(raw.topic || matchedSlot.topic).trim(),
      keywords:
        Array.isArray(raw.keywords) && raw.keywords.length > 0
          ? raw.keywords.map((k) => String(k).trim()).slice(0, 5)
          : [matchedSlot.topic],
      level,
      statement,
      wordCount: Math.max(10, wordCount),
      options,
      correctOptionIds,
      feedback: {
        successReinforcement:
          String(raw.successReinforcement || '').trim() ||
          'Gabarito fundamentado nas diretrizes oficiais da disciplina.',
        distractorExplanations:
          raw.distractorExplanations && typeof raw.distractorExplanations === 'object'
            ? raw.distractorExplanations
            : {},
        trapExplanation:
          String(raw.trapExplanation || '').trim() ||
          `Atenção aos detalhes literais e exceções cobradas pela banca ${blueprint.board}.`,
      },
      difficultyB,
      discriminationA,
      sourceModel: usedModel,
    };

    const apexEval = evaluateQuestionApexFidelity(
      builtItem,
      blueprint.questionFormat,
      boardDna
    );
    builtItem.apexFidelityScore = apexEval.fidelityApexScore;

    return builtItem;
  });

  // Registra em segundo plano no Laboratório de Ápice (Seção 2B) quando o candidato está autenticado
  void KnowledgeRepository.recordApexBenchmarksAsync(
    blueprint.board,
    normalizedQuestions.map((q) => {
      const subj = blueprint.subjects.find((s) => s.id === q.subjectId);
      return {
        question: q,
        subjectName: subj?.name || q.subjectId,
        evaluation: evaluateQuestionApexFidelity(q, blueprint.questionFormat, boardDna),
      };
    })
  );

  return {
    questions: normalizedQuestions,
    modelUsed: usedModel,
  };
}
