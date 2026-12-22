import type { ExamBlueprint } from './examBlueprint.ts';

// Níveis pedagógicos mapeados para a escala contínua b_i in [-2.0, +2.0] da TRI
export type KnowledgeLevel =
  | 'iniciante'
  | 'intermediario'
  | 'avancado'
  | 'especialista';

// Alternativa identificada por ID estável ('a'..'e' ou 'C'/'E') para permitir embaralhamento seguro
export interface QuestionOption {
  id: string;
  text: string;
}

// Feedback pedagógico em 3 camadas (herdado e evoluído do CLF-C02 Turbo)
export interface PedagogicalFeedback {
  successReinforcement: string; // Camada 1: Fundamentação técnica/legal direta do gabarito
  distractorExplanations: Record<string, string>; // Camada 2: Por que cada opção incorreta falha
  trapExplanation: string; // Camada 3: Pegadinha clássica da banca (ex.: inversão de prazo/conceito no Cebraspe)
}

// Item gerado dinamicamente pelo Orquestrador de Streaming AI
export interface QuestionItem {
  id: string;
  blueprintId: string;
  subjectId: string;
  topic: string;
  keywords: string[]; // Usado no índice compacto anti-repetição e nos cards de revisão pós-erro
  level: KnowledgeLevel;
  statement: string;
  wordCount: number; // L_i: total de palavras (enunciado + opções) para estimar tempo esperado t_esp(b_i, L_i)
  options: QuestionOption[];
  correctOptionIds: string[]; // Suporta escolha única, Certo/Errado (['C'] | ['E']) e múltipla resposta AWS
  feedback: PedagogicalFeedback;
  difficultyB: number; // b_i in [-2.0, +2.0] (dificuldade na TRI)
  discriminationA: number; // a_i > 0 (poder de discriminação do item na TRI)
  apexFidelityScore?: number; // Phi_apice in [0, 100]: nota do Juiz Comparador contra provas reais da banca
  sourceModel?: string; // Modelo Gemini utilizado na geração (auditoria de fallback)
}

// Telemetria bruta capturada silenciosamente a cada questão respondida (entrada do decisionEngine)
export interface AttemptTelemetry {
  questionId: string;
  blueprintId: string;
  subjectId: string;
  topic: string;
  keywords: string[];
  difficultyB: number; // b_i
  discriminationA: number; // a_i
  guessingC: number; // c_i gravado no momento da resposta (0.20, 0.25 ou 0.50)
  wordCount: number; // L_i (palavras lidas)
  timeSpentSeconds: number; // t_i (tempo real gasto pelo aluno na questão)
  optionSwitches: number; // m_i (quantas vezes trocou de alternativa antes de confirmar)
  selectedOptionIds: string[]; // Vazio [] quando deixada em branco (ex.: estratégia Cebraspe)
  isCorrect: boolean | null; // true = acerto, false = erro, null = deixada em branco
  timestamp: number; // Epoch ms para cálculo de Delta t na curva de esquecimento R_k(t)
}

// Snapshot completo persistido localmente (localStorage) e exportável via backup .json
export interface UserProgressSnapshot {
  version: string;
  exportedAt: number;
  activeBlueprintId: string;
  customBlueprints: ExamBlueprint[]; // Permite cadastrar novos concursos ilimitados pelo usuário
  questionHistory: QuestionItem[]; // Memória compacta anti-repetição e fonte dos cards de erro
  attempts: AttemptTelemetry[]; // Série histórica longitudinal para cálculo do vetor cognitivo S_k
}
