import type {
  AdminQuestion,
  AnswerPayload,
  ContentReview,
  EssayEvaluationReport,
  EssaySubmissionModality,
  EssayTopicProposal,
  ExamAttempt,
  ExamSubmissionResult,
  HandwritingTranscriptionResult,
  LibraryItem,
  LiveEditalItem,
  LiveJournalItem,
  StudentProfile,
  StudentProgress,
  StudyArea,
} from '../types/mvp.ts';
import { supabase } from './auth.ts';

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  timeoutMs = 20_000
): Promise<T> {
  let response: Response;

  try {
    // getSession renova o token quando ele está perto de expirar.
    const { data } = await supabase.auth.getSession();
    response = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.session?.access_token ?? ''}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError('Sem conexão com o servidor. Verifique sua internet.', 'network', 0);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) await supabase.auth.signOut({ scope: 'local' });
    throw new ApiError(
      payload?.error?.message ?? 'O servidor não respondeu como esperado. Tente novamente.',
      payload?.error?.code ?? 'unknown',
      response.status
    );
  }
  return payload as T;
}

const AI_TIMEOUT = 100_000;

export type ProfilePatch = Partial<
  Pick<
    StudentProfile,
    'name' | 'area' | 'targetConcurso' | 'board' | 'level' | 'selectedSubjects' | 'onboardingCompleted'
  >
>;

export const api = {
  me: () => request<StudentProfile>('GET', '/me'),
  updateProfile: (patch: ProfilePatch) => request<StudentProfile>('PUT', '/me/profile', patch),
  setMark: (kind: 'material' | 'erro', itemId: string, marked: boolean) =>
    request<unknown>('PUT', `/me/marks/${kind}/${encodeURIComponent(itemId)}`, { marked }),
  progress: () => request<StudentProgress>('GET', '/progress'),

  openExam: (slotId: string) => request<ExamAttempt>('POST', '/exams', { slotId }),
  attempt: (id: string) => request<ExamAttempt>('GET', `/attempts/${id}`),
  startAttempt: (id: string) => request<ExamAttempt>('POST', `/attempts/${id}/start`),
  saveAnswer: (id: string, { questionId, ...answer }: AnswerPayload) =>
    request<unknown>('PUT', `/attempts/${id}/answers/${questionId}`, answer),
  submitAttempt: (id: string, answers: AnswerPayload[]) =>
    request<ExamSubmissionResult>('POST', `/attempts/${id}/submit`, { answers }),
  abandonAttempt: (id: string) =>
    request<{ penaltyPoints: number }>('POST', `/attempts/${id}/abandon`),

  editais: () => request<{ items: LiveEditalItem[] }>('GET', '/editais'),
  journal: () => request<{ items: LiveJournalItem[] }>('GET', '/journal'),
  library: () => request<{ items: LibraryItem[] }>('GET', '/library'),

  askTutor: (
    message: string,
    history: Array<{ sender: 'tutor' | 'student'; text: string }>,
    screen: string
  ) =>
    request<{ text: string; sources: string[] }>(
      'POST',
      '/tutor',
      { message, history, screen },
      AI_TIMEOUT
    ),

  proposeEssay: (subjectId: string) =>
    request<{ id: string; proposal: EssayTopicProposal }>(
      'POST',
      '/essays/proposal',
      { subjectId },
      AI_TIMEOUT
    ),
  transcribeEssay: (image: string, mimeType: string) =>
    request<HandwritingTranscriptionResult>(
      'POST',
      '/essays/transcribe',
      { image, mimeType },
      AI_TIMEOUT
    ),
  evaluateEssay: (
    id: string,
    body: { text: string; modality: EssaySubmissionModality; ocrSigma: number }
  ) => request<EssayEvaluationReport>('POST', `/essays/${id}/evaluate`, body, AI_TIMEOUT),

  adminReviews: () => request<{ items: ContentReview[] }>('GET', '/admin/reviews'),
  approveReview: (id: string, payload: Record<string, unknown>, supersededIds: string[]) =>
    request<unknown>('POST', `/admin/reviews/${id}/approve`, { payload, supersededIds }),
  rejectReview: (id: string) => request<unknown>('POST', `/admin/reviews/${id}/reject`),
  adminQuestions: (status: 'pendente' | 'verificada_auto') =>
    request<{
      items: AdminQuestion[];
      subjects: Array<{ id: string; name: string; area: StudyArea }>;
    }>('GET', `/admin/questions?status=${status}`),
  approveQuestion: (id: string, subjectId: string) =>
    request<unknown>('POST', `/admin/questions/${id}/approve`, { subjectId }),
  rejectQuestion: (id: string) => request<unknown>('POST', `/admin/questions/${id}/reject`),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Algo deu errado. Tente novamente.';
}

export function formatDateTime(value: string | number): string {
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
