import type {
  ExamKind,
  MockExam,
  MockExamQuestion,
  StudentProfile,
} from '../types/mvp.ts';
import { AREA_CATALOG } from '../mocks/areas.ts';
import { invokeGeminiSecure } from './geminiGatewayClient.ts';
import {
  buildInstantExamFromBrain,
  saveGeneratedQuestionsToBank,
} from './instantQuestionBank.ts';

const EXAM_MODELS = [
  'gemini-3.8-flash',
  'gemini-3-flash',
  'gemini-3.8-flash-lite',
] as const;

interface RawGeneratedQuestion {
  subject?: string;
  topic?: string;
  difficulty?: string;
  statement?: string;
  options?: Array<{ id?: string; text?: string }>;
  correctOptionId?: string;
  errorReasonHint?: string;
  correctionAction?: string;
  recommendedMaterialTitle?: string;
}

function extractJsonText(raw: unknown): string {
  const data = raw as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text ?? '')
    .join('')
    .trim();
  if (!text) {
    throw new Error('A IA não retornou questões válidas.');
  }
  return text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
}

function normalizeQuestion(
  raw: RawGeneratedQuestion,
  idx: number,
  board: StudentProfile['board']
): MockExamQuestion | null {
  if (!raw.statement || !Array.isArray(raw.options) || raw.options.length < 4) {
    return null;
  }

  const allowedIds = ['A', 'B', 'C', 'D', 'E'] as const;
  const options = raw.options.slice(0, 5).map((opt, optIdx) => ({
    id: allowedIds[optIdx],
    text: String(opt?.text ?? '').trim(),
  }));

  if (options.some((o) => !o.text)) return null;

  const rawCorrect = String(raw.correctOptionId ?? 'A').trim().toUpperCase();
  const validCorrect = (allowedIds as readonly string[]).includes(rawCorrect)
    ? (rawCorrect as 'A' | 'B' | 'C' | 'D' | 'E')
    : 'A';

  const diffRaw = String(raw.difficulty ?? 'Média');
  const difficulty: MockExamQuestion['difficulty'] =
    diffRaw === 'Fácil' || diffRaw === 'Difícil' ? diffRaw : 'Média';

  return {
    id: `live-q-${Date.now()}-${idx + 1}`,
    board,
    subject: String(raw.subject ?? 'Conhecimentos Específicos').trim(),
    topic: String(raw.topic ?? 'Tema da banca').trim(),
    difficulty,
    statement: String(raw.statement).trim(),
    options,
    correctOptionId: validCorrect,
    errorReasonHint: String(
      raw.errorReasonHint ??
        `Atenção às palavras-chave e exceções cobradas pela banca ${board}.`
    ).trim(),
    correctionAction: String(
      raw.correctionAction ??
        'Revise o conceito central e resolva mais duas questões semelhantes.'
    ).trim(),
    recommendedMaterialTitle: String(
      raw.recommendedMaterialTitle ??
        `Resumo de ${raw.subject ?? 'Revisão'}`
    ).trim(),
  };
}

function cacheKeyForExam(userId: string | undefined, examId: string): string {
  return `1conc_live_exam_v1_${userId || 'anon'}_${examId}`;
}

export function getCachedLiveExam(
  userId: string | undefined,
  examId: string
): MockExam | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(cacheKeyForExam(userId, examId));
    if (!raw) return null;
    return JSON.parse(raw) as MockExam;
  } catch {
    return null;
  }
}

export function clearCachedLiveExam(
  userId: string | undefined,
  examId: string
): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(cacheKeyForExam(userId, examId));
  } catch {
    // ignore
  }
}

/**
 * Gera uma prova real em tempo real via Gemini Gateway seguindo a regra exata:
 * - 'orientativa' / 'diagnostico': criada a partir da EVOLUÇÃO do aluno (lacunas, nível e matérias escolhidas).
 * - 'avaliativa_real': criada estritamente conforme EXIGÊNCIAS DA BANCA e NÍVEL DO CONCURSO.
 */
export async function generateLiveAdaptiveExam(params: {
  student: StudentProfile;
  examId: string;
  examKind: ExamKind;
  examTitle: string;
  questionCount: number;
  durationMinutes: number;
  forceNew?: boolean;
}): Promise<MockExam> {
  const {
    student,
    examId,
    examKind,
    examTitle,
    questionCount,
    durationMinutes,
    forceNew = false,
  } = params;

  if (!forceNew) {
    const cached = getCachedLiveExam(student.userId, examId);
    if (cached && cached.questions.length > 0) {
      return cached;
    }

    // Abertura INSTANTÂNEA a partir do cérebro no Supabase (sem esperar a API da Gemini!)
    const instant = await buildInstantExamFromBrain({
      student,
      examId,
      examKind,
      examTitle,
      questionCount,
      durationMinutes,
    });
    if (instant) {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem(
            cacheKeyForExam(student.userId, examId),
            JSON.stringify(instant)
          );
        }
      } catch {
        // ignore
      }
      return instant;
    }
  }

  const areaMeta = AREA_CATALOG[student.area];

  const recentGaps = Array.from(
    new Set(
      Object.values(student.examResults).flatMap((res) =>
        res.wrongDiagnoses.map((d) => `${d.subject}: ${d.topic}`)
      )
    )
  ).slice(0, 8);

  const isOfficialFinal = examKind === 'avaliativa_real';

  const ruleInstruction = isOfficialFinal
    ? [
        `MODO: PROVA AVALIATIVA REAL / SIMULADO OFICIAL.`,
        `Crie questões FIÉIS às exigências oficiais da banca ${student.board} e ao nível real do concurso "${student.targetConcurso}" (${areaMeta.name}).`,
        `Distribua os assuntos de forma equilibrada entre as disciplinas cobradas nesse concurso, sem restringir apenas aos erros recentes do aluno.`,
        `Aplique o estilo de cobrança, pegadinhas e rigor característicos da banca ${student.board}.`,
      ].join('\n')
    : [
        `MODO: ${examKind === 'diagnostico' ? 'TESTE DIAGNÓSTICO INICIAL' : 'TREINO ORIENTATIVO ADAPTATIVO'}.`,
        `Crie questões personalizadas a partir da EVOLUÇÃO do aluno.`,
        `Nível atual declarado/estimado do aluno: ${student.level}.`,
        student.selectedSubjects.length > 0
          ? `Priorize as matérias escolhidas pelo aluno: ${student.selectedSubjects.join(', ')}.`
          : `Cubra os principais fundamentos de ${areaMeta.name}.`,
        recentGaps.length > 0
          ? `Foque especialmente nas lacunas recentes detectadas do aluno: ${recentGaps.join(' | ')}.`
          : `Misture questões de nível fundamental e intermediário para mapear o ponto de partida do aluno.`,
      ].join('\n');

  const prompt = [
    `Você é elaborador sênior de provas de concurso público no Brasil.`,
    `Gere exatamente ${questionCount} questões inéditas de múltipla escolha com 5 alternativas (A, B, C, D, E) em português do Brasil.`,
    ruleInstruction,
    `Retorne SOMENTE um JSON válido no formato exato abaixo (sem markdown):`,
    `{`,
    `  "questions": [`,
    `    {`,
    `      "subject": "Nome da disciplina",`,
    `      "topic": "Tópico específico",`,
    `      "difficulty": "Fácil" | "Média" | "Difícil",`,
    `      "statement": "Enunciado claro e completo no padrão da banca ${student.board}",`,
    `      "options": [`,
    `        { "id": "A", "text": "..." },`,
    `        { "id": "B", "text": "..." },`,
    `        { "id": "C", "text": "..." },`,
    `        { "id": "D", "text": "..." },`,
    `        { "id": "E", "text": "..." }`,
    `      ],`,
    `      "correctOptionId": "A",`,
    `      "errorReasonHint": "Explicação objetiva da armadilha ou motivo da alternativa correta",`,
    `      "correctionAction": "Ação prática curta para dominar o tema",`,
    `      "recommendedMaterialTitle": "Nome curto do capítulo/resumo a revisar"`,
    `    }`,
    `  ]`,
    `}`,
  ].join('\n');

  const response = await invokeGeminiSecure({
    parts: [{ text: prompt }],
    models: EXAM_MODELS,
    temperature: isOfficialFinal ? 0.35 : 0.55,
    responseMimeType: 'application/json',
    timeoutMs: 45000,
  });

  const jsonText = extractJsonText(response.rawResponseData);
  const parsed = JSON.parse(jsonText) as { questions?: RawGeneratedQuestion[] };

  const normalized = (parsed.questions ?? [])
    .map((q, idx) => normalizeQuestion(q, idx, student.board))
    .filter((q): q is MockExamQuestion => q !== null);

  if (normalized.length === 0) {
    throw new Error('Não foi possível montar as questões desta prova. Tente novamente.');
  }

  const generatedExam: MockExam = {
    id: examId,
    area: student.area,
    board: student.board,
    title: examTitle,
    subtitle: isOfficialFinal
      ? `Elaborada conforme as exigências da banca ${student.board} e o nível de ${student.targetConcurso}.`
      : `Montada a partir da sua evolução atual (${student.level}) para fortalecer seus pontos críticos.`,
    durationMinutes,
    isDiagnostic: examKind === 'diagnostico',
    examKind,
    category: isOfficialFinal ? 'simulado' : 'revisao',
    questions: normalized,
  };

  // Retroalimenta o cérebro no Supabase em segundo plano para acelerar futuras provas
  void saveGeneratedQuestionsToBank({
    questions: normalized,
    area: student.area,
    organ: student.targetConcurso,
  });

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(
        cacheKeyForExam(student.userId, examId),
        JSON.stringify(generatedExam)
      );
    }
  } catch {
    // ignore
  }

  return generatedExam;
}

/**
 * Gera um lote rápido em segundo plano para completar provas completas (15/20/30 questões)
 * sem travar o aluno na tela de carregamento. Cada lote salvo enriquece o cérebro no Supabase!
 */
export async function generateBackgroundExamBatch(params: {
  student: StudentProfile;
  examKind: ExamKind;
  batchSize: number;
  existingStatements: string[];
}): Promise<MockExamQuestion[]> {
  const { student, examKind, batchSize, existingStatements } = params;
  const areaMeta = AREA_CATALOG[student.area];
  const isOfficialFinal = examKind === 'avaliativa_real';

  const avoidList = existingStatements
    .slice(-12)
    .map((s) => `- ${s.slice(0, 70)}`)
    .join('\n');

  const prompt = [
    `Você é elaborador sênior de provas de concurso público no Brasil.`,
    `Gere exatamente ${batchSize} questões inéditas de múltipla escolha (A, B, C, D, E) em português.`,
    isOfficialFinal
      ? `PADRÃO OFICIAL: banca ${student.board}, concurso "${student.targetConcurso}" (${areaMeta.name}), rigor real de prova.`
      : `PADRÃO ADAPTATIVO: área ${areaMeta.name}, nível ${student.level}${
          student.selectedSubjects.length > 0
            ? `, foco em: ${student.selectedSubjects.join(', ')}`
            : ''
        }.`,
    avoidList
      ? `NÃO repita nem parafraseie estas questões já presentes na prova:\n${avoidList}`
      : '',
    `Retorne SOMENTE um JSON válido:`,
    `{"questions":[{"subject":"...","topic":"...","difficulty":"Fácil"|"Média"|"Difícil","statement":"...","options":[{"id":"A","text":"..."},{"id":"B","text":"..."},{"id":"C","text":"..."},{"id":"D","text":"..."},{"id":"E","text":"..."}],"correctOptionId":"A","errorReasonHint":"...","correctionAction":"...","recommendedMaterialTitle":"..."}]}`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await invokeGeminiSecure({
    parts: [{ text: prompt }],
    models: EXAM_MODELS,
    temperature: isOfficialFinal ? 0.35 : 0.6,
    responseMimeType: 'application/json',
    timeoutMs: 35000,
  });

  const jsonText = extractJsonText(response.rawResponseData);
  const parsed = JSON.parse(jsonText) as { questions?: RawGeneratedQuestion[] };

  const normalized = (parsed.questions ?? [])
    .map((q, idx) => normalizeQuestion(q, idx, student.board))
    .filter((q): q is MockExamQuestion => q !== null);

  if (normalized.length > 0) {
    // Salva automaticamente no cérebro (Supabase) para baratear e acelerar próximas provas!
    void saveGeneratedQuestionsToBank({
      questions: normalized,
      area: student.area,
      organ: student.targetConcurso,
    });
  }

  return normalized;
}
