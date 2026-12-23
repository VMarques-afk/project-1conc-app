import type {
  AbandonmentPenaltyRecord,
  ExamKind,
  ExamSubmissionResult,
  StudentProfile,
  StudyArea,
} from '../types/mvp.ts';
import { getCloudAuthSession, getCloudConfig } from './cloudSyncService.ts';

function buildAuthHeaders(accessToken: string, publishableKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: publishableKey,
    Authorization: `Bearer ${accessToken}`,
  };
}

/**
 * Busca o perfil isolado do aluno autenticado no Supabase (RLS: auth.uid() = user_id).
 * Um aluno jamais recebe dados de outro aluno.
 */
export async function fetchStudentProfileFromCloud(): Promise<Partial<StudentProfile> | null> {
  const session = getCloudAuthSession();
  const { projectUrl, publishableKey } = getCloudConfig();
  if (!session?.accessToken || !projectUrl || !publishableKey) return null;

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/student_study_profiles?user_id=eq.${encodeURIComponent(session.userId)}&limit=1`,
      {
        method: 'GET',
        headers: buildAuthHeaders(session.accessToken, publishableKey),
      }
    );

    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const r = rows[0];
    return {
      userId: String(r.user_id || session.userId),
      email: String(r.email || session.email),
      name: String(r.full_name || session.email.split('@')[0]),
      area: (r.area as StudyArea) || 'direito',
      targetConcurso: String(r.target_concurso || ''),
      board: (r.board as StudentProfile['board']) || 'FGV',
      level: (r.level as StudentProfile['level']) || 'intermediario',
      selectedSubjects: Array.isArray(r.selected_subjects)
        ? (r.selected_subjects as string[])
        : [],
      onboardingCompleted: Boolean(r.onboarding_completed),
      diagnosticCompleted: Boolean(r.diagnostic_completed),
      streakDays: Number(r.streak_days ?? 1),
      integrityScore: Number(r.integrity_score ?? 100),
    };
  } catch {
    return null;
  }
}

/**
 * Salva/atualiza o perfil do aluno e suas matérias de interesse selecionadas no Supabase.
 */
export async function upsertStudentProfileToCloud(profile: StudentProfile): Promise<void> {
  const session = getCloudAuthSession();
  const { projectUrl, publishableKey } = getCloudConfig();
  if (!session?.accessToken || !projectUrl || !publishableKey) return;

  try {
    await fetch(`${projectUrl}/rest/v1/student_study_profiles?on_conflict=user_id`, {
      method: 'POST',
      headers: {
        ...buildAuthHeaders(session.accessToken, publishableKey),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        user_id: session.userId,
        email: profile.email,
        full_name: profile.name,
        area: profile.area,
        target_concurso: profile.targetConcurso,
        board: profile.board,
        level: profile.level,
        selected_subjects: profile.selectedSubjects || [],
        onboarding_completed: profile.onboardingCompleted,
        diagnostic_completed: profile.diagnosticCompleted,
        streak_days: profile.streakDays,
        integrity_score: Math.max(0, Math.min(100, profile.integrityScore)),
        updated_at: new Date().toISOString(),
      }),
    });
  } catch {
    // Silencioso para manter experiência fluida offline-first
  }
}

/**
 * Grava uma prova concluída (orientativa, diagnóstica ou avaliativa_real) no histórico privado do aluno.
 */
export async function recordExamCompletionToCloud(
  result: ExamSubmissionResult,
  examKind: ExamKind
): Promise<void> {
  const session = getCloudAuthSession();
  const { projectUrl, publishableKey } = getCloudConfig();
  if (!session?.accessToken || !projectUrl || !publishableKey) return;

  try {
    await fetch(`${projectUrl}/rest/v1/student_exam_sessions`, {
      method: 'POST',
      headers: {
        ...buildAuthHeaders(session.accessToken, publishableKey),
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        user_id: session.userId,
        exam_id: result.examId,
        exam_title: result.examTitle,
        exam_kind: examKind,
        area: result.area,
        board: result.board,
        status: 'completed',
        total_questions: result.totalQuestions,
        answered_count: result.totalQuestions,
        correct_count: result.correctCount,
        score_percent: result.scorePercent,
        penalty_points: 0,
        elapsed_seconds: result.elapsedSeconds,
      }),
    });
  } catch {
    // Silencioso
  }
}

/**
 * Registra o abandono punitivo de uma Prova Avaliativa Real no banco do aluno.
 */
export async function recordExamAbandonmentToCloud(
  penalty: AbandonmentPenaltyRecord,
  board: string,
  examKind: ExamKind = 'avaliativa_real'
): Promise<void> {
  const session = getCloudAuthSession();
  const { projectUrl, publishableKey } = getCloudConfig();
  if (!session?.accessToken || !projectUrl || !publishableKey) return;

  try {
    await fetch(`${projectUrl}/rest/v1/student_exam_sessions`, {
      method: 'POST',
      headers: {
        ...buildAuthHeaders(session.accessToken, publishableKey),
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        user_id: session.userId,
        exam_id: penalty.examId,
        exam_title: penalty.examTitle,
        exam_kind: examKind,
        area: penalty.area,
        board,
        status: 'abandoned',
        total_questions: penalty.totalQuestions,
        answered_count: penalty.answeredCount,
        correct_count: 0,
        score_percent: 0,
        penalty_points: penalty.penaltyPoints,
        elapsed_seconds: 0,
        reason: penalty.reason,
      }),
    });
  } catch {
    // Silencioso
  }
}
