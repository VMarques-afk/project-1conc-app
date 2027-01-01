import type { ContestExam } from './mvp.ts';

export type LessonDepth = 'rapida' | 'completa' | 'detalhada';
export type TopicStatus =
  | 'nova'
  | 'em_andamento'
  /** Venceu um nível e o próximo está liberado. */
  | 'avancar'
  | 'concluida'
  | 'dispensada'
  | 'revisar';

/** 1 fundamentos, 2 aprofundamento, 3 nível de prova. */
export type Level = 1 | 2 | 3;

/** O que o Professor sabe do aluno em uma matéria. */
export interface ProfessorView {
  level: Level;
  name: string;
  /** Falso enquanto não há respostas suficientes para medir. */
  measured: boolean;
  reason: string;
}

export interface TrailTopic {
  subjectId: string;
  subjectName: string;
  topic: string;
  /** Parte esperada da prova, em %. É tendência, não garantia. */
  share: number;
  /** Questões reais em que o tópico apareceu. */
  seen: number;
  /** Cabe no tempo que falta até a prova. */
  essential: boolean;
  status: TopicStatus;
  /** Nível a estudar agora e os já vencidos. */
  level: Level;
  passed: Level[];
  score: number | null;
  reviewAt: string | null;
}

export type Confidence = 'alta' | 'media' | 'baixa';

export interface Forecast {
  sample: { total: number; board: number; organ: number };
  confidence: Confidence;
}

export interface Trail {
  pace: { depth: LessonDepth; levels: number; lessonMinutes: number; fits: number; topics: number; phase: string };
  daysLeft: number | null;
  contest: Pick<ContestExam, 'id' | 'organ' | 'role' | 'board'> | null;
  forecast: Forecast;
  topics: TrailTopic[];
  next: TrailTopic | null;
  done: number;
}

export interface LessonTask {
  id: string;
  type: 'escolha' | 'julgar' | 'completar' | 'ordenar';
  prompt: string;
  options: string[];
}

export type FigurePerson =
  | 'professora'
  | 'aluno'
  | 'aluna'
  | 'policial'
  | 'juiza'
  | 'advogado'
  | 'servidora'
  | 'medico'
  | 'cidadao'
  | 'cidada';

export interface FigureItem {
  /** Em "cena", uma pessoa; nas demais figuras, um objeto. */
  icon: string;
  label: string;
  text: string;
}

export interface BookFigure {
  type: 'fluxo' | 'ciclo' | 'lados' | 'mapa' | 'linha_do_tempo' | 'piramide' | 'cena';
  title: string;
  items: FigureItem[];
}

/** Situação de uma página: a última pergunta respondida e, se errou, o próximo reforço. */
export interface PageFeedback {
  done: boolean;
  correct: boolean;
  tries: number;
  question: LessonTask;
  answer: number[];
  explanation: string;
  reinforcement: { explanation: string; example: string; question: LessonTask } | null;
}

export interface Book {
  id: string;
  name: string;
  group: 'edital' | 'base';
  professor: ProfessorView & { placement: boolean };
  topics: Array<{ topic: string; status: TopicStatus; level: Level; passed: Level[] }>;
}

export interface Lesson {
  id: string;
  subjectId: string;
  topic: string;
  depth: LessonDepth;
  level: Level;
  levelName: string;
  professor: ProfessorView & { passed: Level[] };
  minutes: number;
  title: string;
  goal: string;
  status: 'em_andamento' | 'concluida' | 'dispensada';
  sources: string[];
  blocks: Array<{
    title: string;
    opening: string;
    explanation: string;
    figure: BookFigure | null;
    example: string;
    detail: string;
    solved: { question: string; steps: string[]; conclusion: string } | null;
    pitfall: string;
    terms: Array<{ term: string; meaning: string }>;
    remember: string;
    task: LessonTask;
    feedback: PageFeedback | null;
  }>;
  challenge: LessonTask[];
}

export interface LessonResult {
  mode: 'aula' | 'ja_sei' | 'revisao';
  passed: boolean;
  score: number;
  reviewAt: string | null;
  level: Level;
  advice: {
    action: 'avancar' | 'concluir' | 'estudar' | 'voltar' | 'rever';
    level: Level;
    pages: number[];
    text: string;
  };
  tasks: Array<{
    id: string;
    correct: boolean | null;
    answer: number[] | null;
    explanation: string | null;
  }>;
  summary: string[];
}

export type PlacementStep =
  | {
      status: 'pergunta';
      id: string;
      number: number;
      total: number;
      question: {
        id: string;
        topic: string;
        statement: string;
        options: Array<{ id: string; text: string }>;
      };
    }
  | {
      status: 'resultado';
      id: string;
      level: Level;
      levelName: string;
      correct: number;
      total: number;
      review: Array<{
        id: string;
        topic: string;
        statement: string;
        options: Array<{ id: string; text: string }>;
        selected: string | null;
        correctOption: string;
        correct: boolean;
        commentary: string | null;
      }>;
    };

// --- Administração --------------------------------------------------------------------------

export interface ExamAgent {
  id: string;
  name: string;
  organ: string;
  board: string;
  questionFormat: string;
  status: 'ativo' | 'pausado' | 'aposentado';
  statusReason: string | null;
  pausedUntil: string | null;
  rules: {
    style: string[];
    words: [number, number];
    role: string;
    subjects: Array<{ id: string; name: string; weight: number; topics: string[] }>;
  };
  rulesVersion: number;
  priority: number;
  dailyRequests: number;
  requestsToday: number;
  students: number;
  questions: { usable: number; rejected: number };
  gaps: number;
  /** Horas dos planos de estudo mínimo e máximo. */
  plan: { min: number; max: number };
  stock: PlanStock | null;
}

/** Material já guardado para os planos de estudo. */
export interface PlanStock {
  topics: number;
  chapters: number;
  chaptersGoal: number;
  questions: number;
  questionsGoal: number;
  cards: number;
  cardsGoal: number;
  percent: number;
  hours: number;
}

export interface SpendRow {
  key: string;
  requests: number;
  failures: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export interface BrainOverview {
  agents: ExamAgent[];
  unassigned: Array<{ slug: string; title: string; organ: string; board: string }>;
  stock: PlanStock;
  spending: {
    /** Só com a chave paga. */
    dailyBudgetUsd: number | null;
    spentTodayUsd: number | null;
    dailyRequests: number;
    backgroundRequests: number;
    today: SpendRow[];
    week: SpendRow[];
    models: SpendRow[];
  };
  students: Array<{
    id: string;
    name: string;
    target: string;
    board: string;
    daysLeft: number | null;
    dailyMinutes: number;
    exams: number;
    average: number | null;
    lessons: number;
    lastExamAt: string | null;
  }>;
  confirmation: ConfirmationOverview;
}

/** Retrato do momento, para o painel ao vivo. */
/** Alunos simulados: só existem na memória do servidor e não entram nas estatísticas. */
export interface Classroom {
  max: number;
  /** Quando a sala se encerra sozinha. */
  until: string | null;
  students: Array<{
    id: number;
    name: string;
    contest: string;
    level: string;
    subject: string | null;
    topic: string | null;
    doing: string;
    last: 'right' | 'wrong' | null;
    right: number;
    wrong: number;
    chapters: number;
    questions: number;
    cards: number;
    /** Assuntos abertos que ainda não têm capítulo. */
    missing: number;
  }>;
}

export interface LiveSnapshot {
  now: string;
  engines: Array<{
    id: string;
    name: string;
    role: string;
    done: number;
    /** Rodadas sem trabalho: nada a fazer, verba esgotada ou conteúdo recusado. */
    idle: number;
    failed: number;
    running: number;
    lastAt: string | null;
  }>;
  running: Array<{ id: number; engine: string; about: string | null; at: string }>;
  recent: Array<{ id: number; engine: string; about: string | null; ok: boolean; at: string }>;
  classroom: Classroom;
  database: {
    bytes: number;
    tables: Array<{ id: string; label: string; bytes: number; rows: number }>;
  };
  inside: {
    excerpts: number;
    laws: number;
    /** Teses firmadas pelo STJ. */
    precedents: number;
    searchable: number;
    used: number;
    searchesToday: number;
    questions: number;
    questionsWithSource: number;
  };
  outside: {
    ai: { calls: number; failures: number };
    sites: Array<{
      host: string;
      calls: number;
      failures: number;
      bytes: number;
      lastAt: string;
    }>;
  };
  spending: {
    budgetUsd: number | null;
    todayUsd: number | null;
    lastCallAt: string | null;
    refusedLastHour: { calls: number; refused: number };
    lastRefusal: { at: string; reason: string } | null;
  };
}

/** O que o motor de confirmação liberaria e bloquearia. Por enquanto, ele só observa. */
export interface ConfirmationOverview {
  subjects: Array<{
    id: string;
    name: string;
    total: number;
    checked: number;
    released: number;
    errors: Array<{ type: string; count: number }>;
  }>;
  withoutMotor: Array<{ id: string; name: string; total: number }>;
}

export interface AgentForecast extends Forecast {
  topics: Array<Pick<TrailTopic, 'subjectId' | 'subjectName' | 'topic' | 'share' | 'seen'>>;
}

export interface PastExam {
  id: string;
  board: string;
  organ: string;
  role: string;
  examYear: number;
  booklet: string | null;
  sourceUrl: string | null;
  totalQuestions: number | null;
  status: 'lendo' | 'revisao' | 'publicada' | 'falhou';
  errorMessage: string | null;
  report: Record<string, number>;
  pending: number;
  unclassified: number;
  approved: number;
}

export interface PastExamUpload {
  board: string;
  organ: string;
  role: string;
  examYear: number;
  booklet: string;
  examPdf: string;
  keyPdf: string;
  examUrl: string;
  keyUrl: string;
  rightsConfirmed: boolean;
}
