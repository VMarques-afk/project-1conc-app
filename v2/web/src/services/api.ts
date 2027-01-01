import type {
  AdminQuestion,
  AnswerPayload,
  ContentReview,
  ContestExam,
  EssayEvaluationReport,
  EssaySubmissionModality,
  EssayTopicProposal,
  ExamAttempt,
  ExamSubmissionResult,
  HandwritingTranscriptionResult,
  LibraryItem,
  TutorMessage,
  LiveEditalItem,
  LiveJournalItem,
  StudentProfile,
  StudentProgress,
  StudyArea,
  StudyCard,
  StudyOverview,
  StudyPlan,
} from '../types/mvp.ts';
import type {
  AgentForecast,
  BrainOverview,
  LiveSnapshot,
  Book,
  Lesson,
  LessonResult,
  Level,
  PastExam,
  PastExamUpload,
  PageFeedback,
  PlacementStep,
  Trail,
} from '../types/school.ts';
import { accessToken, signOut } from './auth.ts';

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
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs = 20_000
): Promise<T> {
  let response: Response;

  try {
    const token = await accessToken();
    response = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError('Sem conexão com o servidor. Verifique sua internet.', 'network', 0);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) await signOut();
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
  > & {
    /** Texto vazio remove a escolha. */
    targetContest: string;
    examDate: string;
    dailyMinutes: number;
  }
>;

export const api = {
  /** Quem já tem cadastro recebe o acesso na hora; os demais entram pelo link do e-mail. */
  emailLogin: (email: string) =>
    request<{ registered: false } | { registered: true; userId: string; token: string }>(
      'POST',
      '/auth/email',
      { email }
    ),
  me: () => request<StudentProfile>('GET', '/me'),
  updateProfile: (patch: ProfilePatch) => request<StudentProfile>('PUT', '/me/profile', patch),
  setMark: (kind: 'material' | 'erro', itemId: string, marked: boolean) =>
    request<unknown>('PUT', `/me/marks/${kind}/${encodeURIComponent(itemId)}`, { marked }),
  progress: () => request<StudentProgress>('GET', '/progress'),

  study: () => request<StudyOverview>('GET', '/study'),
  studyPlan: (contestId: string | null) =>
    request<StudyPlan>(
      'GET',
      `/study/plan${contestId ? `?contest=${encodeURIComponent(contestId)}` : ''}`
    ),
  studyCards: (subjectId: string | null) =>
    request<{ items: StudyCard[] }>(
      'GET',
      `/study/cards${subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : ''}`
    ),
  rateStudyCard: (id: string, rating: 'errei' | 'quase' | 'sabia') =>
    request<{ box: number; dueAt: string }>('PUT', `/study/cards/${id}`, { rating }),
  addStudyTime: (subjectId: string, seconds: number) =>
    request<unknown>('POST', '/study/time', { subjectId, seconds }),

  school: () => request<Trail>('GET', '/school'),
  books: () => request<{ books: Book[] }>('GET', '/school/books'),
  startPlacement: (subjectId: string) =>
    request<PlacementStep>('POST', '/school/placements', { subjectId }),
  answerPlacement: (id: string, questionId: string, selectedOption: string | null) =>
    request<PlacementStep>('POST', `/school/placements/${id}/answers`, {
      questionId,
      selectedOption,
    }),
  /** Sem nível, o Professor escolhe. */
  openLesson: (subjectId: string, topic: string, level: number | null) =>
    request<{ status: 'preparando'; level: Level; levelName: string } | { status: 'pronta'; lesson: Lesson }>(
      'POST',
      '/school/lessons',
      { subjectId, topic, level }
    ),
  answerLessonTask: (lessonId: string, taskId: string, answer: number[]) =>
    request<PageFeedback>('POST', `/school/lessons/${lessonId}/tasks/${taskId}`, { answer }),
  finishLesson: (lessonId: string, answers: Record<string, number[]>) =>
    request<LessonResult>('POST', `/school/lessons/${lessonId}/finish`, { answers }),

  exams: () => request<{ contests: ContestExam[] }>('GET', '/exams'),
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

  tutorHistory: () => request<{ items: TutorMessage[] }>('GET', '/tutor'),
  clearTutor: () => request<unknown>('DELETE', '/tutor'),
  askTutor: (message: string, screen: string) =>
    request<{ text: string; sources: string[] }>(
      'POST',
      '/tutor',
      { message, screen },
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

  adminAgents: () => request<BrainOverview>('GET', '/admin/agents'),
  adminLive: () => request<LiveSnapshot>('GET', '/admin/live'),
  openClassroom: (count: number) => request<unknown>('POST', '/admin/classroom', { count }),
  setAgentStatus: (id: string, action: 'pausar' | 'reativar') =>
    request<unknown>('POST', `/admin/agents/${id}/status`, { action }),
  agentForecast: (id: string) => request<AgentForecast>('GET', `/admin/agents/${id}/forecast`),
  adminPastExams: () => request<{ items: PastExam[] }>('GET', '/admin/past-exams'),
  uploadPastExam: (body: PastExamUpload) =>
    request<unknown>('POST', '/admin/past-exams', body, AI_TIMEOUT),
  publishPastExam: (id: string) =>
    request<{ approved: number }>('POST', `/admin/past-exams/${id}/publish`),
  retryPastExam: (id: string) => request<unknown>('POST', `/admin/past-exams/${id}/retry`),

  adminReviews: () => request<{ items: ContentReview[] }>('GET', '/admin/reviews'),
  approveReview: (id: string, payload: Record<string, unknown>, supersededIds: string[]) =>
    request<unknown>('POST', `/admin/reviews/${id}/approve`, { payload, supersededIds }),
  rejectReview: (id: string) => request<unknown>('POST', `/admin/reviews/${id}/reject`),
  adminQuestions: (status: 'pendente' | 'verificada_auto') =>
    request<{
      items: AdminQuestion[];
      subjects: Array<{ id: string; name: string; area: StudyArea | 'concursos' }>;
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
