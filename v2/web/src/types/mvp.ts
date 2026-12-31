export type StudyArea = 'direito' | 'policial' | 'ti';
export type StudentLevel = 'iniciante' | 'intermediario' | 'avancado';
export type ExamBoard = 'CEBRASPE' | 'FGV' | 'FCC' | 'VUNESP' | 'CESGRANRIO';
export type ExamKind = 'diagnostico' | 'orientativa' | 'nao_oficial' | 'avaliativa_real';

export interface AreaMetadata {
  id: StudyArea;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  targetConcursos: string[];
  recommendedBoards: ExamBoard[];
  journalTitle: string;
  journalEditionLabel: string;
  themeLabel: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

/** Questão durante a prova: a API nunca envia o gabarito nesta fase. */
export interface ExamQuestion {
  id: string;
  number: number;
  subject: string;
  topic: string;
  statement: string;
  options: QuestionOption[];
  selectedOption: string | null;
  timeSpentMs: number;
  optionSwitches: number;
}

export type AttemptStatus =
  | 'preparando'
  | 'pronta'
  | 'em_andamento'
  | 'concluida'
  | 'abandonada'
  | 'falhou';

export interface ExamAttempt {
  id: string;
  slotId: string;
  title: string;
  kind: ExamKind;
  board: ExamBoard;
  penaltyFactor: number;
  durationMinutes: number;
  questionCount: number;
  status: AttemptStatus;
  errorMessage: string | null;
  deadlineAt: string | null;
  serverNow: string;
  questions: ExamQuestion[];
}

export interface AnswerPayload {
  questionId: string;
  selectedOption: string | null;
  timeSpentMs: number;
  optionSwitches: number;
}

export interface WrongQuestionDiagnosis {
  questionId: string;
  questionNumber: number;
  subject: string;
  topic: string;
  statement: string;
  options: QuestionOption[];
  selectedOptionId: string | null;
  correctOptionId: string;
  errorType: string;
  diagnosis: string;
  commentary: string | null;
  sources: string[];
  aiGenerated: boolean;
  humanReviewed: boolean;
}

export interface ExamSubmissionResult {
  attemptId: string;
  examId: string;
  examTitle: string;
  area: StudyArea;
  board: ExamBoard;
  penaltyFactor: number;
  completedAt: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  scorePercent: number;
  elapsedSeconds: number;
  isDiagnostic: boolean;
  wrongDiagnoses: WrongQuestionDiagnosis[];
}

export interface AbandonmentPenaltyRecord {
  id: string;
  examId: string;
  examTitle: string;
  area: StudyArea;
  abandonedAt: string;
  answeredCount: number;
  totalQuestions: number;
  penaltyPoints: number;
}

export interface StudentProfile {
  userId: string;
  name: string;
  email: string;
  area: StudyArea;
  targetConcurso: string;
  board: ExamBoard;
  level: StudentLevel;
  selectedSubjects: string[];
  areaSubjects: Array<{ id: string; name: string }>;
  onboardingCompleted: boolean;
  diagnosticCompleted: boolean;
  streakDays: number;
  integrityScore: number;
  isAdmin: boolean;
  tutorEnabled: boolean;
  completedMaterialIds: string[];
  reviewedErrorIds: string[];
  penalties: AbandonmentPenaltyRecord[];
  examResults: Record<string, ExamSubmissionResult>;
}

export interface SubjectState {
  subjectId: string;
  subjectName: string;
  normalizedMastery: number;
  retentionR: number;
  answeredCount: number;
  isConfident: boolean;
  recommendedLevel: 'iniciante' | 'intermediario' | 'avancado' | 'especialista';
  needsSpacedReview: boolean;
  priorityOmega: number;
}

export interface ReviewCard {
  id: string;
  questionId: string;
  subjectName: string;
  topic: string;
  badgeLabel: string;
  headline: string;
  retentionPercent: number;
  hoursUntilReviewDue: number;
  statement: string | null;
  correctAnswer: string | null;
  commentary: string | null;
}

export interface StudentProgress {
  subjects: SubjectState[];
  nextBatch: Array<{ subjectId: string; subjectName: string; topic: string; questionCount: number }>;
  cards: ReviewCard[];
}

export interface LiveEditalItem {
  id: string;
  slug: string;
  title: string;
  organ: string;
  board: string;
  examYear: number;
  status: 'Aberto' | 'Previsto' | 'Histórico';
  categoryTrack: string;
  sourceUrl: string | null;
  requirementsSummary: string | null;
  keySubjects: string[];
  discoveredAt: string;
}

export interface StudySubject {
  id: string;
  name: string;
  weightPercent: number;
  /** 0 a 1; `null` enquanto não houver respostas. */
  mastery: number | null;
  retention: number | null;
  stabilityDays: number | null;
  needsReview: boolean;
  answeredCount: number;
  cards: { total: number; due: number; learned: number };
}

export interface TutorMessage {
  id: number;
  sender: 'tutor' | 'student';
  text: string;
  sources: string[];
  insertedAt: string;
}

export interface StudyBlock {
  subjectId: string;
  subjectName: string;
  topic: string;
  /** Tópico escolhido porque o aluno errou questões ou cards dele. */
  weak: boolean;
  minutes: number;
  steps: { theory: number; questions: number; review: number };
}

export interface StudyOverview {
  today: string;
  contest: Pick<ContestExam, 'id' | 'organ' | 'role' | 'board'> | null;
  contests: Array<Pick<ContestExam, 'id' | 'organ' | 'role' | 'board'> & { area: StudyArea }>;
  examDate: string | null;
  daysLeft: number | null;
  dailyMinutes: number;
  phase: { id: string; label: string; summary: string; tips: string[] };
  subjects: StudySubject[];
  week: Array<{ date: string; blocks: StudyBlock[] }>;
  nextExam: { slotId: string; title: string; date: string; days: number };
  history: Array<{
    id: string;
    title: string;
    finishedAt: string;
    scorePercent: number;
    correctCount: number;
    questionCount: number;
  }>;
  time: {
    days: Array<{ date: string; seconds: number }>;
    today: Array<{ subjectId: string; seconds: number }>;
  };
  corrections: Array<ReviewCard & { subjectId: string }>;
}

export interface PlanDay {
  date: string;
  /** `topic` é a posição em `StudyPlan.topics`. */
  blocks: Array<{ topic: number; minutes: number }>;
}

export interface PlanMonth {
  month: string;
  phases: string[];
  /** 1 (começo do plano) a 4 (reta final). */
  intensity: number;
  mix: { theory: number; questions: number; review: number };
  exams: number;
  days: PlanDay[];
}

export interface StudyPlan
  extends Pick<StudyOverview, 'today' | 'contest' | 'contests' | 'examDate' | 'dailyMinutes'> {
  /** Falso quando o aluno só olha o plano de outro concurso. */
  mine: boolean;
  planUntil: string;
  assumedDate: boolean;
  days: number;
  load: {
    id: 'folgado' | 'equilibrado' | 'apertado';
    availableHours: number;
    min: { hours: number; minutesPerDay: number | null };
    max: { hours: number; minutesPerDay: number | null };
  };
  subjects: Array<{
    id: string;
    name: string;
    points: number;
    minHours: number;
    maxHours: number;
    doneHours: number;
    plannedMinutes: number;
  }>;
  topics: Array<{
    subjectId: string;
    topic: string;
    minHours: number;
    maxHours: number;
    plannedMinutes: number;
    material: { chapters: number; questions: number; cards: number };
  }>;
  months: PlanMonth[];
}

export interface StudyCard {
  id: string;
  subjectId: string;
  topic: string;
  kind: 'conceito' | 'regra' | 'pegadinha' | 'macete';
  front: string;
  back: string;
  origin: 'acervo' | 'ia';
  sourceReferences: string[];
  box: number;
}

export interface ContestExam {
  id: string;
  organ: string;
  role: string;
  status: 'aberto' | 'previsto';
  board: ExamBoard;
  questionCount: number;
  durationMinutes: number;
}

export interface LiveJournalItem {
  id: string;
  kind: 'lei' | 'noticia' | 'edital';
  normIdentifier: string;
  title: string;
  section: 'Legislação' | 'Editais & Bancas';
  summary: string;
  /** Abertura do texto original, já sem marcação. */
  paragraphs: string[];
  previousRule: string | null;
  newRule: string | null;
  officialUrl: string | null;
  /** Agência que publicou; nas leis revisadas e nos editais, nulo. */
  source: string | null;
  imageUrl: string | null;
  imageCredit: string | null;
  /** Por que merece destaque agora ("Prazo", "Regra nova"...). */
  priority: string | null;
  publishedAtMs: number;
  tags: string[];
}

export interface LibraryItem {
  id: string;
  subject: string;
  topic: string;
  sourceReference: string;
  content: string;
  effectiveDate: string;
}

export type EssaySubmissionModality = 'handwritten' | 'typed';

export interface EssayTopicProposal {
  title: string;
  motivatingContext: string;
  commandPrompts: string[];
  targetSubjectId: string;
  targetTopic: string;
  minLines: number;
  maxLines: number;
}

export interface HandwritingTranscriptionResult {
  transcribedText: string;
  estimatedLineCount: number;
  legibilityScore: number;
  uncertaintySigmaOcr: number;
  uncertainWords: string[];
  isLegibleForGrading: boolean;
  inspectorNotesPtBr: string;
}

export interface EssayEvaluationReport {
  contentMacroScore: number;
  grammarPenaltyDiscount: number;
  finalScore: number;
  maxScore: number;
  uncertaintySigmaGrade: number;
  criteriaBreakdown: Array<{
    criterionName: string;
    score: number;
    maxScore: number;
    feedbackPtBr: string;
  }>;
  grammarIssues: string[];
  detectedGaps: Array<{ subjectId: string; topic: string; descriptionPtBr: string }>;
  overallSynthesisPtBr: string;
}

export interface ContentReview {
  id: string;
  kind: 'lei' | 'edital' | 'material';
  externalId: string;
  title: string;
  sourceUrl: string | null;
  payload: Record<string, unknown>;
  supersededCandidates: Array<{ id: string; sourceReference: string; content: string }>;
  createdAt: string;
}

export interface AdminQuestion {
  id: string;
  board: string;
  organ: string;
  examYear: number;
  subjectTag: string;
  topicTag: string;
  subjectId: string | null;
  statement: string;
  options: QuestionOption[];
  correctOptionIds: string[];
  officialCommentary: string | null;
  origin: 'prova_real' | 'ia';
}
