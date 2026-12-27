import type { StudentProfile } from '../types/mvp.ts';
import { getCloudAuthSession, getCloudConfig } from './cloudSyncService.ts';
import { invokeGeminiSecure } from './geminiGatewayClient.ts';

export type StudyPhase =
  | 'reta_final'
  | 'intensivo'
  | 'ritmo_constante'
  | 'base_detalhada';

export interface StudyPhaseInfo {
  phase: StudyPhase;
  label: string;
  description: string;
  daysLeft: number | null;
  intervalScale: number; // Encurta revisão espaçada quando a prova está próxima
}

export interface StudyFlashcard {
  id: string;
  subject: string;
  topic: string;
  front: string;
  back: string;
  intervalDays: number;
  reps: number;
  nextReviewAt: string;
  lastRating?: 'again' | 'good' | 'easy' | null;
}

const SRS_LADDER = [1, 3, 7, 15, 30] as const;

export function computeStudyPhase(examDateIso: string | null): StudyPhaseInfo {
  if (!examDateIso) {
    return {
      phase: 'ritmo_constante',
      label: 'Ritmo constante',
      description: 'Defina a data da prova para ajustar automaticamente a intensidade e as revisões.',
      daysLeft: null,
      intervalScale: 1,
    };
  }

  const targetMs = Date.parse(`${examDateIso}T23:59:59`);
  if (!Number.isFinite(targetMs)) {
    return {
      phase: 'ritmo_constante',
      label: 'Ritmo constante',
      description: 'Siga com blocos equilibrados entre teoria, questões e revisão.',
      daysLeft: null,
      intervalScale: 1,
    };
  }

  const daysLeft = Math.max(0, Math.ceil((targetMs - Date.now()) / (24 * 60 * 60 * 1000)));

  if (daysLeft <= 15) {
    return {
      phase: 'reta_final',
      label: 'Reta final',
      description: 'Foco máximo em revisão rápida, lei seca e erros recorrentes.',
      daysLeft,
      intervalScale: 0.4,
    };
  }
  if (daysLeft <= 60) {
    return {
      phase: 'intensivo',
      label: 'Intensivo',
      description: 'Priorize simulados, tópicos de maior peso e fechamento de lacunas.',
      daysLeft,
      intervalScale: 0.7,
    };
  }
  if (daysLeft > 150) {
    return {
      phase: 'base_detalhada',
      label: 'Base detalhada',
      description: 'Construa fundamentos sólidos com calma antes de acelerar nos simulados.',
      daysLeft,
      intervalScale: 1,
    };
  }
  return {
    phase: 'ritmo_constante',
    label: 'Ritmo constante',
    description: 'Equilíbrio diário entre conteúdo novo, treino e repetição espaçada.',
    daysLeft,
    intervalScale: 0.85,
  };
}

export function nextIntervalDays(
  currentReps: number,
  rating: 'again' | 'good' | 'easy',
  intervalScale: number
): { intervalDays: number; reps: number } {
  if (rating === 'again') {
    return { intervalDays: 1, reps: 0 };
  }
  const nextReps = rating === 'easy' ? currentReps + 2 : currentReps + 1;
  const ladderIdx = Math.min(SRS_LADDER.length - 1, Math.max(0, nextReps - 1));
  const scaled = Math.max(1, Math.round(SRS_LADDER[ladderIdx] * intervalScale));
  return { intervalDays: scaled, reps: nextReps };
}

function authHeaders(): Record<string, string> | null {
  const session = getCloudAuthSession();
  const { publishableKey } = getCloudConfig();
  if (!session?.accessToken) return null;
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${session.accessToken}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchStudyPrefsFromCloud(): Promise<{
  examDate: string | null;
  dailyMinutes: number;
}> {
  const headers = authHeaders();
  const session = getCloudAuthSession();
  if (!headers || !session?.userId) {
    return { examDate: null, dailyMinutes: 60 };
  }
  const { projectUrl } = getCloudConfig();

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/student_study_profiles?select=exam_date,daily_study_minutes&user_id=eq.${encodeURIComponent(session.userId)}&limit=1`,
      { headers }
    );
    if (!res.ok) return { examDate: null, dailyMinutes: 60 };
    const rows = (await res.json()) as Array<{
      exam_date: string | null;
      daily_study_minutes: number | null;
    }>;
    return {
      examDate: rows[0]?.exam_date ?? null,
      dailyMinutes: rows[0]?.daily_study_minutes ?? 60,
    };
  } catch {
    return { examDate: null, dailyMinutes: 60 };
  }
}

export async function saveStudyPrefsToCloud(
  examDate: string | null,
  dailyMinutes: number
): Promise<void> {
  const headers = authHeaders();
  const session = getCloudAuthSession();
  if (!headers || !session?.userId) return;
  const { projectUrl } = getCloudConfig();

  try {
    await fetch(
      `${projectUrl}/rest/v1/student_study_profiles?user_id=eq.${encodeURIComponent(session.userId)}`,
      {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({
          exam_date: examDate || null,
          daily_study_minutes: Math.max(15, Math.min(600, Math.round(dailyMinutes))),
        }),
      }
    );
  } catch {
    // silencioso
  }
}

export async function fetchFlashcards(): Promise<StudyFlashcard[]> {
  const headers = authHeaders();
  if (!headers) return [];
  const { projectUrl } = getCloudConfig();

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/study_flashcards?select=id,subject,topic,front,back,interval_days,reps,next_review_at,last_rating&order=next_review_at.asc&limit=100`,
      { headers }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      id: string;
      subject: string;
      topic: string;
      front: string;
      back: string;
      interval_days: number;
      reps: number;
      next_review_at: string;
      last_rating: 'again' | 'good' | 'easy' | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      subject: r.subject,
      topic: r.topic,
      front: r.front,
      back: r.back,
      intervalDays: r.interval_days,
      reps: r.reps,
      nextReviewAt: r.next_review_at,
      lastRating: r.last_rating,
    }));
  } catch {
    return [];
  }
}

export async function rateFlashcard(
  card: StudyFlashcard,
  rating: 'again' | 'good' | 'easy',
  intervalScale: number
): Promise<StudyFlashcard> {
  const { intervalDays, reps } = nextIntervalDays(card.reps, rating, intervalScale);
  const nextReviewAt = new Date(
    Date.now() + intervalDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const headers = authHeaders();
  const { projectUrl } = getCloudConfig();
  if (headers) {
    await fetch(
      `${projectUrl}/rest/v1/study_flashcards?id=eq.${encodeURIComponent(card.id)}`,
      {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({
          interval_days: intervalDays,
          reps,
          next_review_at: nextReviewAt,
          last_rating: rating,
        }),
      }
    ).catch(() => undefined);
  }

  return {
    ...card,
    intervalDays,
    reps,
    nextReviewAt,
    lastRating: rating,
  };
}

export async function generateFlashcardsWithAi(
  student: StudentProfile,
  count = 5
): Promise<StudyFlashcard[]> {
  const weakTopics = Object.values(student.examResults)
    .flatMap((r) => r.wrongDiagnoses.map((d) => `${d.subject}: ${d.topic}`))
    .slice(0, 6);

  const prompt = [
    `Crie exatamente ${count} flashcards curtos de repetição espaçada em português para concurso público.`,
    `Concurso-alvo: ${student.targetConcurso} | Banca: ${student.board} | Nível: ${student.level}.`,
    weakTopics.length > 0
      ? `Priorize estas lacunas recentes do aluno: ${weakTopics.join(' | ')}.`
      : student.selectedSubjects.length > 0
        ? `Priorize estas matérias escolhidas: ${student.selectedSubjects.join(', ')}.`
        : `Cubra os fundamentos mais cobrados pela banca ${student.board}.`,
    `Retorne SOMENTE JSON válido (sem markdown):`,
    `{"cards":[{"subject":"...","topic":"...","front":"Pergunta direta","back":"Resposta curta e objetiva"}]}`,
  ].join('\n');

  const response = await invokeGeminiSecure({
    parts: [{ text: prompt }],
    models: ['gemini-3.8-flash', 'gemini-3-flash', 'gemini-3.8-flash-lite'],
    temperature: 0.45,
    responseMimeType: 'application/json',
    timeoutMs: 30000,
  });

  const data = response.rawResponseData as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text ?? '')
    .join('')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  if (!rawText) throw new Error('A IA não retornou cards válidos.');
  const parsed = JSON.parse(rawText) as {
    cards?: Array<{ subject?: string; topic?: string; front?: string; back?: string }>;
  };

  const valid = (parsed.cards ?? []).filter((c) => c.front && c.back);
  if (valid.length === 0) throw new Error('Nenhum card válido retornado.');

  const headers = authHeaders();
  const session = getCloudAuthSession();
  const { projectUrl } = getCloudConfig();
  if (!headers || !session?.userId) return [];

  const insertPayload = valid.map((c) => ({
    user_id: session.userId,
    subject: String(c.subject ?? 'Revisão Geral').trim(),
    topic: String(c.topic ?? 'Conceito-chave').trim(),
    front: String(c.front).trim(),
    back: String(c.back).trim(),
    interval_days: 1,
    reps: 0,
    next_review_at: new Date().toISOString(),
  }));

  const res = await fetch(`${projectUrl}/rest/v1/study_flashcards`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=representation' },
    body: JSON.stringify(insertPayload),
  });

  if (!res.ok) throw new Error('Não foi possível salvar os cards gerados.');
  const rows = (await res.json()) as Array<{
    id: string;
    subject: string;
    topic: string;
    front: string;
    back: string;
    interval_days: number;
    reps: number;
    next_review_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    topic: r.topic,
    front: r.front,
    back: r.back,
    intervalDays: r.interval_days,
    reps: r.reps,
    nextReviewAt: r.next_review_at,
    lastRating: null,
  }));
}
