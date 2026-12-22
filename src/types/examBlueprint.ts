// Formatos de questão suportados pela plataforma
export type QuestionFormat =
  | 'multiple_choice_5'
  | 'multiple_choice_4'
  | 'true_false_penalty';

// Famílias / Trilhas de estudo para organização do catálogo multi-concursos
export type StudyCategoryTrack =
  | 'policial'
  | 'tribunais_juridico'
  | 'fiscal_bancario'
  | 'administrativo_previdenciario'
  | 'enem_vestibular'
  | 'certificacoes_ti'
  | 'outros';

// Régua oficial de pontuação do concurso ou certificação
export interface ScoringScale {
  min: number;
  max: number;
  passingScore: number;
}

// Disciplina (concurso) ou Domínio (certificação) — enxuto, sem textos estáticos em memória
export interface ExamSubject {
  id: string;
  name: string;
  weightPercent: number; // Peso percentual da disciplina na prova (0 a 100)
  syllabusTopics: string[]; // Chaves enxutas do edital usadas para busca sob demanda no BD
}

// Contrato Mestre de qualquer Concurso Público ou Certificação
export interface ExamBlueprint {
  id: string;
  title: string;
  board: string; // Ex.: 'Cebraspe', 'FGV', 'Cesgranrio', 'Vunesp', 'Pearson VUE'
  categoryTrack?: StudyCategoryTrack;
  requirementsSummary?: string;
  questionFormat: QuestionFormat;
  penaltyFactor: number; // Ex.: 1.0 no Cebraspe (1 errada anula 1 certa), 0 em múltipla escolha
  scoringScale: ScoringScale;
  hasEssay: boolean;
  essayRubric?: string[];
  subjects: ExamSubject[];
}

/**
 * Parâmetro psicométrico c_i (acerto casual / "chute") para o modelo logístico da TRI:
 * P(U_i = 1 | theta) = c_i + (1 - c_i) / (1 + exp(-a_i * (theta - b_i)))
 */
export function getGuessingParameterC(format: QuestionFormat): number {
  switch (format) {
    case 'multiple_choice_5':
      return 0.20;
    case 'multiple_choice_4':
      return 0.25;
    case 'true_false_penalty':
      return 0.50;
  }
}
