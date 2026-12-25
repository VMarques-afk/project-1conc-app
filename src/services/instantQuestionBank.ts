import type {
  ExamKind,
  MockExam,
  MockExamQuestion,
  StudentProfile,
  StudyArea,
} from '../types/mvp.ts';
import { getCloudAuthSession, getCloudConfig } from './cloudSyncService.ts';

const BANK_CACHE_KEY = '1conc_instant_qbank_v1';
const BANK_TTL_MS = 24 * 60 * 60 * 1000; // Atualiza o banco local 1× por dia

interface RawPastExamRow {
  id: string;
  board: string;
  organ: string;
  exam_year: number;
  subject_tag: string;
  topic_tag: string;
  question_format: string;
  statement: string;
  options: Array<{ id?: string; text?: string }>;
  correct_option_ids: string[] | null;
  official_commentary: string | null;
  style_tags: string[] | null;
}

interface CachedBank {
  fetchedAtMs: number;
  rows: RawPastExamRow[];
}

let inMemoryBank: CachedBank | null = null;

function readCachedBank(): CachedBank | null {
  if (inMemoryBank && Date.now() - inMemoryBank.fetchedAtMs < BANK_TTL_MS) {
    return inMemoryBank;
  }
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(BANK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBank;
    if (Date.now() - parsed.fetchedAtMs < BANK_TTL_MS && Array.isArray(parsed.rows)) {
      inMemoryBank = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCachedBank(rows: RawPastExamRow[]): void {
  const payload: CachedBank = { fetchedAtMs: Date.now(), rows };
  inMemoryBank = payload;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BANK_CACHE_KEY, JSON.stringify(payload));
    }
  } catch {
    // ignore
  }
}

async function fetchBankRowsFromSupabase(): Promise<RawPastExamRow[]> {
  const cached = readCachedBank();
  if (cached && cached.rows.length > 0) {
    return cached.rows;
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  const session = getCloudAuthSession();
  const headers: Record<string, string> = {
    apikey: publishableKey,
    'Content-Type': 'application/json',
  };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }

  const url =
    `${projectUrl}/rest/v1/past_real_exam_items` +
    `?select=id,board,organ,exam_year,subject_tag,topic_tag,question_format,statement,options,correct_option_ids,official_commentary,style_tags` +
    `&order=exam_year.desc&limit=120`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Banco instantâneo indisponível (${res.status}).`);
  }

  const rows = (await res.json()) as RawPastExamRow[];
  if (rows.length > 0) {
    writeCachedBank(rows);
  }
  return rows;
}

function mapRowToQuestion(
  row: RawPastExamRow,
  fallbackBoard: StudentProfile['board']
): MockExamQuestion | null {
  if (!row.statement || !Array.isArray(row.options) || row.options.length < 2) {
    return null;
  }

  const allowedIds = ['A', 'B', 'C', 'D', 'E'] as const;
  const options = row.options.slice(0, 5).map((opt, idx) => ({
    id: allowedIds[idx],
    text: String(opt?.text ?? '').trim(),
  }));

  if (options.some((o) => !o.text)) return null;

  const rawCorrect = String(row.correct_option_ids?.[0] ?? 'A').trim().toUpperCase();
  const correctOptionId =
    rawCorrect === 'C' && options.length === 2
      ? 'A'
      : rawCorrect === 'E' && options.length === 2
        ? 'B'
        : (allowedIds as readonly string[]).includes(rawCorrect)
          ? (rawCorrect as 'A' | 'B' | 'C' | 'D' | 'E')
          : 'A';

  const boardUpper = row.board.toUpperCase();
  const normalizedBoard: StudentProfile['board'] = boardUpper.includes('CEBRASPE')
    ? 'CEBRASPE'
    : boardUpper.includes('FGV')
      ? 'FGV'
      : boardUpper.includes('FCC')
        ? 'FCC'
        : boardUpper.includes('VUNESP')
          ? 'VUNESP'
          : boardUpper.includes('CESGRANRIO')
            ? 'CESGRANRIO'
            : fallbackBoard;

  return {
    id: `bank-${row.id}`,
    subject: row.subject_tag,
    topic: row.topic_tag,
    board: normalizedBoard,
    difficulty: row.exam_year >= 2025 ? 'Média' : 'Difícil',
    statement: row.statement,
    options,
    correctOptionId,
    errorReasonHint:
      row.official_commentary ||
      `Revise os conceitos essenciais de ${row.topic_tag} no padrão ${normalizedBoard}.`,
    correctionAction: `Revise "${row.topic_tag}" em ${row.subject_tag} no Livro de Estudos.`,
    recommendedMaterialTitle: `${row.subject_tag} — ${row.topic_tag}`,
  };
}

function scoreRowRelevance(
  row: RawPastExamRow,
  area: StudyArea,
  student: StudentProfile,
  examKind: ExamKind
): number {
  const tags = (row.style_tags ?? []).join(' ').toLowerCase();
  const hay = `${row.organ} ${row.subject_tag} ${row.topic_tag} ${tags}`.toLowerCase();

  let score = 0;

  // Filtro prioritário pela área do aluno
  if (area === 'direito' && /direito|judici|tribunal|oab|constitui|administrativ|civil/.test(hay)) {
    score += 10;
  } else if (area === 'policial' && /polícia|policial|prf|penal|processo|trânsito|ctb|segurança/.test(hay)) {
    score += 10;
  } else if (area === 'ti' && /rede|tcp|segurança|cripto|sql|banco|cloud|nuvem|ti\b|tcu|receita|dados/.test(hay)) {
    score += 10;
  } else if (/base|portugu|matem|lógica|rlm|crase/.test(hay)) {
    score += 6;
  }

  // Questões de múltipla escolha ficam mais uniformes na interface atual
  if (row.question_format === 'multiple_choice_5') score += 4;

  // Banca oficial (peso forte em provas oficiais)
  if (row.board.toUpperCase().includes(student.board)) {
    score += examKind === 'avaliativa_real' ? 8 : 3;
  }

  // Evolução do aluno (peso forte em provas de teste/orientativas)
  if (examKind === 'orientativa' || examKind === 'diagnostico') {
    const chosenLower = student.selectedSubjects.map((s) => s.toLowerCase());
    if (chosenLower.some((s) => hay.includes(s.split(' ')[0]))) {
      score += 6;
    }

    const gapTopics = Object.values(student.examResults).flatMap((r) =>
      r.wrongDiagnoses.map((d) => d.subject.toLowerCase())
    );
    if (gapTopics.some((g) => hay.includes(g.split(' ')[0]))) {
      score += 7;
    }
  }

  return score;
}

/**
 * Monta uma prova INSTANTANEAMENTE (<50ms do cache / <200ms na 1ª carga)
 * direto do banco `past_real_exam_items` do Supabase, sem travar esperando a IA.
 */
export async function buildInstantExamFromBrain(params: {
  student: StudentProfile;
  examId: string;
  examKind: ExamKind;
  examTitle: string;
  questionCount: number;
  durationMinutes: number;
}): Promise<MockExam | null> {
  const { student, examId, examKind, examTitle, questionCount, durationMinutes } = params;

  try {
    const rows = await fetchBankRowsFromSupabase();
    if (rows.length === 0) return null;

    const ranked = rows
      .map((row) => ({
        row,
        score: scoreRowRelevance(row, student.area, student, examKind),
      }))
      .sort((a, b) => b.score - a.score);

    const questions: MockExamQuestion[] = [];
    for (const entry of ranked) {
      if (questions.length >= questionCount) break;
      const mapped = mapRowToQuestion(entry.row, student.board);
      if (mapped && mapped.options.length >= 4) {
        questions.push(mapped);
      }
    }

    if (questions.length < Math.min(3, questionCount)) {
      return null;
    }

    const weightMultiplier =
      examKind === 'avaliativa_real' ? 2 : examKind === 'nao_oficial' ? 1 : 1;

    return {
      id: examId,
      area: student.area,
      board: student.board,
      title: examTitle,
      subtitle:
        examKind === 'avaliativa_real'
          ? `Prova Oficial (${weightMultiplier}× peso) • Padrão ${student.board} para ${student.targetConcurso}.`
          : examKind === 'nao_oficial'
            ? 'Prova não oficial para treino livre e ganho de ritmo.'
            : 'Prova de teste adaptada ao seu nível e matérias escolhidas.',
      durationMinutes,
      isDiagnostic: examKind === 'diagnostico',
      examKind,
      category:
        examKind === 'avaliativa_real'
          ? 'simulado'
          : examKind === 'diagnostico'
            ? 'diagnostico'
            : 'revisao',
      questions,
    };
  } catch {
    return null;
  }
}

/** Pré-carrega o banco de questões em segundo plano logo após login/abertura do app. */
export function prefetchInstantQuestionBank(): void {
  void fetchBankRowsFromSupabase().catch(() => {
    // silencioso
  });
}

function quickContentHash(input: string): string {
  const normalized = input.toLowerCase().replace(/\s+/g, ' ').trim();
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Retroalimenta o cérebro no Supabase com questões novas geradas pela IA.
 * - Com o tempo, o banco cresce sozinho e os próximos alunos abrem provas completas
 *   em milissegundos com consumo quase zero de tokens!
 * - Idempotente via content_hash (ignora duplicatas automaticamente).
 */
export async function saveGeneratedQuestionsToBank(params: {
  questions: MockExamQuestion[];
  area: StudyArea;
  organ: string;
}): Promise<number> {
  const { questions, area, organ } = params;
  if (questions.length === 0) return 0;

  const session = getCloudAuthSession();
  const { projectUrl, publishableKey } = getCloudConfig();
  if (!session?.accessToken) return 0; // RLS exige usuário autenticado para gravar

  const currentYear = new Date().getFullYear();
  const payload = questions.map((q) => {
    const wordCount = q.statement.split(/\s+/).filter(Boolean).length;
    return {
      board: q.board,
      organ,
      exam_year: currentYear,
      subject_tag: q.subject,
      topic_tag: q.topic,
      question_format: 'multiple_choice_5',
      statement: q.statement,
      options: q.options.map((o) => ({ id: o.id, text: o.text })),
      correct_option_ids: [q.correctOptionId],
      official_commentary: q.errorReasonHint,
      word_count: wordCount,
      style_tags: [area, 'ia_validada'],
      content_hash: quickContentHash(`${q.board}|${q.subject}|${q.statement}`),
    };
  });

  try {
    const res = await fetch(`${projectUrl}/rest/v1/past_real_exam_items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: publishableKey,
        Authorization: `Bearer ${session.accessToken}`,
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) return 0;

    // Atualiza também o cache local imediato para que a próxima prova já veja essas questões
    const existing = readCachedBank()?.rows ?? [];
    const seenHashes = new Set(
      existing.map((r) => quickContentHash(`${r.board}|${r.subject_tag}|${r.statement}`))
    );
    const addedRows: RawPastExamRow[] = payload
      .filter((p) => !seenHashes.has(p.content_hash))
      .map((p) => ({
        id: `local-${p.content_hash}`,
        board: p.board,
        organ: p.organ,
        exam_year: p.exam_year,
        subject_tag: p.subject_tag,
        topic_tag: p.topic_tag,
        question_format: p.question_format,
        statement: p.statement,
        options: p.options,
        correct_option_ids: p.correct_option_ids,
        official_commentary: p.official_commentary,
        style_tags: p.style_tags,
      }));

    if (addedRows.length > 0) {
      writeCachedBank([...addedRows, ...existing].slice(0, 250));
    }

    return addedRows.length;
  } catch {
    return 0;
  }
}
