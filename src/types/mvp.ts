export type StudyArea = 'direito' | 'policial' | 'ti';

export type StudentLevel = 'iniciante' | 'intermediario' | 'avancado';

export type ExamBoard = 'CEBRASPE' | 'FGV' | 'FCC' | 'VUNESP' | 'CESGRANRIO';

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

export interface QuestionOptionItem {
  id: 'A' | 'B' | 'C' | 'D' | 'E';
  text: string;
}

export interface MockExamQuestion {
  id: string;
  subject: string;
  topic: string;
  board: ExamBoard;
  difficulty: 'Fácil' | 'Média' | 'Difícil';
  statement: string;
  options: QuestionOptionItem[];
  correctOptionId: 'A' | 'B' | 'C' | 'D' | 'E';
  errorReasonHint: string;
  correctionAction: string;
  recommendedMaterialTitle: string;
}

export type ExamKind = 'diagnostico' | 'orientativa' | 'nao_oficial' | 'avaliativa_real';

export interface MockExam {
  id: string;
  title: string;
  subtitle: string;
  area: StudyArea;
  board: ExamBoard;
  durationMinutes: number;
  category: 'diagnostico' | 'simulado' | 'ineditas' | 'revisao';
  examKind?: ExamKind;
  weightMultiplier?: number;
  isDiagnostic?: boolean;
  questions: MockExamQuestion[];
}

export interface WrongQuestionDiagnosis {
  questionId: string;
  questionNumber: number;
  subject: string;
  topic: string;
  selectedOptionId: string | null;
  correctOptionId: string;
  statementExcerpt: string;
  gapSummary: string;
  howToFix: string;
  recommendedMaterialTitle: string;
}

export interface ExamSubmissionResult {
  examId: string;
  examTitle: string;
  area: StudyArea;
  board: ExamBoard;
  completedAt: string;
  totalQuestions: number;
  correctCount: number;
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
  reason: string;
}

export interface AreaNewsArticle {
  id: string;
  area: StudyArea;
  section: 'Legislação' | 'Bancas & Editais' | 'Jurisprudência' | 'Tendências da Prova';
  headline: string;
  summary: string;
  body: string[];
  publishedAt: string;
  readTimeMinutes: number;
  author: string;
  impactLevel: 'Alto Impacto' | 'Monitoramento' | 'Análise';
  isLead?: boolean;
  tags: string[];
}

export interface EditalItem {
  id: string;
  area: StudyArea;
  organ: string;
  role: string;
  board: ExamBoard;
  status: 'Aberto' | 'Previsto' | 'Autorizado';
  vacancies: string;
  salary: string;
  examDate: string;
  syllabusCoveragePercent: number;
  keySubjects: string[];
}

export interface StudyMaterialItem {
  id: string;
  area: StudyArea;
  title: string;
  subject: string;
  type: 'Resumo Cirúrgico' | 'Mapa Mental' | 'Lei Esquematizada' | 'Caderno de Jurisprudência';
  readTime: string;
  updatedAt: string;
  priority: 'Alta' | 'Média' | 'Revisão';
  excerpt: string;
}

export interface ErrorNotebookEntry {
  id: string;
  area: StudyArea;
  subject: string;
  topic: string;
  board: ExamBoard;
  errorType: 'Lacuna Conceitual' | 'Pegadinha de Banca' | 'Leitura Apressada';
  status: 'Crítico' | 'Em Revisão' | 'Dominado';
  lastMissedAt: string;
  questionExcerpt: string;
  correctionGuide: string;
  nextReviewLabel: string;
}

export interface StudentProfile {
  userId?: string;
  name: string;
  email: string;
  area: StudyArea;
  targetConcurso: string;
  board: ExamBoard;
  level: StudentLevel;
  selectedSubjects: string[]; // Matérias de interesse escolhidas pelo aluno dentro da sua área
  onboardingCompleted: boolean;
  diagnosticCompleted: boolean;
  streakDays: number;
  integrityScore: number; // 0..100 (cai ao abandonar provas avaliativas reais no meio)
  penalties: AbandonmentPenaltyRecord[];
  examResults: Record<string, ExamSubmissionResult>;
}
