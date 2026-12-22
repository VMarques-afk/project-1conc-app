import type { ExamBlueprint } from '../types/examBlueprint.ts';

export const DEFAULT_BLUEPRINT_ID = 'pf-agente-2026';

/**
 * Presets estruturais enxutos (apenas metadados de régua, pesos e chaves de busca).
 * Nenhum conteúdo jurídico/técnico fica carregado em memória no código:
 * o acervo legal e bibliográfico será consultado sob demanda no Banco de Dados.
 */
export const PRESET_BLUEPRINTS: ExamBlueprint[] = [
  {
    id: 'pf-agente-2026',
    title: 'Polícia Federal — Agente de Polícia Federal',
    board: 'Cebraspe',
    categoryTrack: 'policial',
    questionFormat: 'true_false_penalty',
    penaltyFactor: 1.0,
    scoringScale: {
      min: 0,
      max: 120,
      passingScore: 72,
    },
    hasEssay: true,
    essayRubric: [
      'Apresentação e Estrutura Textual',
      'Desenvolvimento do Tema e Argumentação Jurídico-Policial',
      'Domínio da Modalidade Escrita Formal da Língua Portuguesa',
    ],
    subjects: [
      {
        id: 'pf-ti',
        name: 'Tecnologia da Informação e Redes',
        weightPercent: 30,
        syllabusTopics: [
          'Redes de Computadores e Protocolos TCP/IP',
          'Segurança da Informação, Criptografia e Malwares',
          'Banco de Dados Relacional, NoSQL e Mineração de Dados',
          'Engenharia de Software e Linguagens (Python/R)',
        ],
      },
      {
        id: 'pf-direito-penal-proc',
        name: 'Direito Penal e Processual Penal',
        weightPercent: 20,
        syllabusTopics: [
          'Inquérito Policial e Provas no Processo Penal',
          'Prisões (Flagrante, Preventiva e Temporária)',
          'Crimes contra a Administração Pública e Fé Pública',
          'Legislação Penal Especial',
        ],
      },
      {
        id: 'pf-direito-const-adm',
        name: 'Direito Constitucional e Administrativo',
        weightPercent: 15,
        syllabusTopics: [
          'Direitos e Garantias Fundamentais',
          'Segurança Pública e Atribuições da PF',
          'Atos Administrativos e Poderes da Administração',
          'Agentes Públicos, Licitações e Improbidade',
        ],
      },
      {
        id: 'pf-portugues',
        name: 'Língua Portuguesa',
        weightPercent: 20,
        syllabusTopics: [
          'Compreensão e Interpretação de Textos',
          'Sintaxe, Pontuação e Crase',
          'Reescrita de Frases e Correspondência Oficial',
        ],
      },
      {
        id: 'pf-rlm-contabilidade',
        name: 'Raciocínio Lógico e Contabilidade Geral',
        weightPercent: 15,
        syllabusTopics: [
          'Lógica Proposicional, Conjuntos e Probabilidade',
          'Patrimônio, Escrituração e Demonstrações Contábeis',
        ],
      },
    ],
  },
  {
    id: 'aws-clf-c02',
    title: 'AWS Certified Cloud Practitioner (CLF-C02)',
    board: 'Pearson VUE / AWS',
    categoryTrack: 'certificacoes_ti',
    questionFormat: 'multiple_choice_4',
    penaltyFactor: 0,
    scoringScale: {
      min: 100,
      max: 1000,
      passingScore: 700,
    },
    hasEssay: false,
    subjects: [
      {
        id: 'aws-cloud-concepts',
        name: 'Conceitos de Nuvem',
        weightPercent: 24,
        syllabusTopics: [
          'Benefícios e Economia da Nuvem AWS',
          'Well-Architected Framework',
          'Estratégias de Migração',
        ],
      },
      {
        id: 'aws-security',
        name: 'Segurança e Conformidade',
        weightPercent: 30,
        syllabusTopics: [
          'Responsabilidade Compartilhada',
          'IAM e Organizations',
          'Criptografia e Proteção',
          'Conformidade e Governança',
        ],
      },
      {
        id: 'aws-technology',
        name: 'Tecnologia e Serviços em Nuvem',
        weightPercent: 34,
        syllabusTopics: [
          'Computação e Containers',
          'Armazenamento',
          'Redes e Entrega de Conteúdo',
          'Bancos de Dados',
        ],
      },
      {
        id: 'aws-billing',
        name: 'Faturamento, Preços e Suporte',
        weightPercent: 12,
        syllabusTopics: [
          'Modelos de Preços',
          'Gerenciamento de Custos',
          'Planos de Suporte AWS',
        ],
      },
    ],
  },
];

export interface BlueprintValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Valida apenas a consistência matemática do edital (soma dos pesos = 100%, régua coerente).
 */
export function validateBlueprint(blueprint: ExamBlueprint): BlueprintValidationResult {
  const errors: string[] = [];

  if (!blueprint.id?.trim()) errors.push('O identificador (id) do edital é obrigatório.');
  if (!blueprint.title?.trim()) errors.push('O título do concurso/certificação é obrigatório.');
  if (!blueprint.board?.trim()) errors.push('A banca examinadora é obrigatória.');
  if (blueprint.penaltyFactor < 0) errors.push('O fator de penalidade não pode ser negativo.');

  const { min, max, passingScore } = blueprint.scoringScale;
  if (min >= max) errors.push('O valor mínimo da régua deve ser menor que o máximo.');
  if (passingScore < min || passingScore > max) {
    errors.push('A nota de corte deve estar entre o mínimo e o máximo da régua.');
  }

  if (!Array.isArray(blueprint.subjects) || blueprint.subjects.length === 0) {
    errors.push('O edital deve possuir pelo menos uma disciplina.');
  } else {
    const seenIds = new Set<string>();
    let totalWeight = 0;

    for (const subj of blueprint.subjects) {
      if (!subj.id?.trim() || seenIds.has(subj.id)) {
        errors.push(`ID de disciplina inválido ou duplicado: "${subj.id}".`);
      }
      seenIds.add(subj.id);

      if (subj.weightPercent <= 0) {
        errors.push(`A disciplina "${subj.name}" deve ter peso maior que 0%.`);
      }
      totalWeight += subj.weightPercent;

      if (!Array.isArray(subj.syllabusTopics) || subj.syllabusTopics.length === 0) {
        errors.push(`A disciplina "${subj.name}" precisa ter ao menos um tópico.`);
      }
    }

    if (Math.abs(totalWeight - 100) > 0.01) {
      errors.push(`A soma dos pesos deve fechar em 100% (atual: ${Number(totalWeight.toFixed(2))}%).`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function resolveBlueprintById(
  blueprintId: string,
  customBlueprints: ExamBlueprint[] = [],
  cloudCatalogBlueprints: ExamBlueprint[] = []
): ExamBlueprint {
  const all = [...customBlueprints, ...cloudCatalogBlueprints, ...PRESET_BLUEPRINTS];
  return (
    all.find((b) => b.id === blueprintId) ||
    all.find((b) => b.id === DEFAULT_BLUEPRINT_ID) ||
    PRESET_BLUEPRINTS[0]
  );
}
