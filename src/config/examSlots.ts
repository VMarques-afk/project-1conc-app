import type { ExamBoard, ExamKind, StudyArea } from '../types/mvp.ts';

export interface ExamSlot {
  id: string;
  title: string;
  subtitle: string;
  area: StudyArea;
  board: ExamBoard;
  durationMinutes: number;
  questionCount: number;
  examKind: ExamKind;
  weightMultiplier: number;
  isDiagnostic?: boolean;
}

const DEFAULT_BOARD_BY_AREA: Record<StudyArea, ExamBoard> = {
  direito: 'FGV',
  policial: 'CEBRASPE',
  ti: 'CEBRASPE',
};

const AREA_SHORT: Record<StudyArea, string> = {
  direito: 'Direito & Tribunais',
  policial: 'Carreiras Policiais',
  ti: 'TI & Dados',
};

/**
 * Definição leve de slots de prova (ZERO questões estáticas no código).
 * As questões reais são carregadas instantaneamente do Supabase (`past_real_exam_items`)
 * e completadas pela IA em segundo plano conforme a evolução ou a banca do aluno.
 */
export function getExamSlotsForArea(
  area: StudyArea,
  studentBoard?: ExamBoard
): ExamSlot[] {
  const board = studentBoard ?? DEFAULT_BOARD_BY_AREA[area];
  const label = AREA_SHORT[area];

  return [
    {
      id: `diagnostico-${area}`,
      title: `Teste Diagnóstico — ${label}`,
      subtitle: 'Calibração inicial rápida para mapear seu ponto de partida.',
      area,
      board,
      durationMinutes: 25,
      questionCount: 10,
      examKind: 'diagnostico',
      weightMultiplier: 1,
      isDiagnostic: true,
    },
    {
      id: `orientativa-${area}`,
      title: `Prova Orientativa — ${label}`,
      subtitle: 'Criada conforme sua evolução e matérias escolhidas para reforçar lacunas.',
      area,
      board,
      durationMinutes: 30,
      questionCount: 15,
      examKind: 'orientativa',
      weightMultiplier: 1,
    },
    {
      id: `nao-oficial-rapida-${area}`,
      title: `Treino Livre — ${label}`,
      subtitle: 'Bloco prático da sua área para ganhar ritmo sem pressão.',
      area,
      board,
      durationMinutes: 30,
      questionCount: 15,
      examKind: 'nao_oficial',
      weightMultiplier: 1,
    },
    {
      id: `nao-oficial-mista-${area}`,
      title: `Bateria Mista — ${board}`,
      subtitle: 'Mistura de conteúdos essenciais e específicos no estilo da banca.',
      area,
      board,
      durationMinutes: 45,
      questionCount: 20,
      examKind: 'nao_oficial',
      weightMultiplier: 1,
    },
    {
      id: `oficial-${area}`,
      title: `Prova Oficial — ${board}`,
      subtitle: 'No formato oficial da banca e do concurso escolhido, com peso 2× no histórico.',
      area,
      board,
      durationMinutes: 60,
      questionCount: 30,
      examKind: 'avaliativa_real',
      weightMultiplier: 2,
    },
  ];
}

export function getDiagnosticSlotForArea(
  area: StudyArea,
  studentBoard?: ExamBoard
): ExamSlot {
  return getExamSlotsForArea(area, studentBoard)[0];
}

export function getExamSlotById(
  examId: string,
  area: StudyArea,
  studentBoard?: ExamBoard
): ExamSlot | undefined {
  const slots = getExamSlotsForArea(area, studentBoard);
  const exact = slots.find((s) => s.id === examId);
  if (exact) return exact;

  // Provas específicas por concurso (vindas de catalog_exam_editais)
  if (examId.startsWith('concurso-')) {
    const slug = examId.replace(/^concurso-/, '');
    const readableName = slug
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
    return {
      id: examId,
      title: `Simulado Oficial — ${readableName}`,
      subtitle: 'Montada com as disciplinas e exigências oficiais deste concurso (peso 2×).',
      area,
      board: studentBoard ?? DEFAULT_BOARD_BY_AREA[area],
      durationMinutes: 40,
      questionCount: 20,
      examKind: 'avaliativa_real',
      weightMultiplier: 2,
    };
  }

  // Compatibilidade com links antigos de /prova/:id
  if (examId.startsWith('diagnostico')) return slots.find((s) => s.examKind === 'diagnostico');
  if (examId.startsWith('nao-oficial')) return slots.find((s) => s.examKind === 'nao_oficial');
  return slots.find((s) => s.examKind === 'avaliativa_real');
}
