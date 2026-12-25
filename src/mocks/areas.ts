import type { AreaMetadata, StudyArea } from '../types/mvp.ts';

export const AREA_CATALOG: Record<StudyArea, AreaMetadata> = {
  direito: {
    id: 'direito',
    name: 'Direito & Tribunais',
    shortName: 'Direito',
    tagline: 'Magistratura, MP, Analista Judiciário, Procuradorias e OAB',
    description:
      'Foco em jurisprudência atualizada, letra seca estratégica e interpretação de casos práticos das bancas de ponta.',
    targetConcursos: [
      'Analista Judiciário — TRF / TRE / TJ',
      'AGU Unificado (Advocacia-Geral da União)',
      'Câmara dos Deputados (Analista / Técnico)',
      'INSS (Técnico do Seguro Social)',
      'Ministério Público & Defensoria',
      'Exame de Ordem (OAB)',
    ],
    recommendedBoards: ['FGV', 'FCC', 'CEBRASPE', 'VUNESP'],
    journalTitle: 'Diário Jurídico Filtrado',
    journalEditionLabel: 'Edição Exclusiva • Tribunais & Legislação',
    themeLabel: 'Vinho Jurídico',
  },
  policial: {
    id: 'policial',
    name: 'Carreiras Policiais',
    shortName: 'Policial',
    tagline: 'PF, PRF, PC, PP e Inteligência de Segurança Pública',
    description:
      'Ritmo de prova sob pressão, legislação extravagante penal, raciocínio lógico e preparo orientado a editais táticos.',
    targetConcursos: [
      'Polícia Federal (Agente / Escrivão / Delegado)',
      'Polícia Rodoviária Federal (PRF)',
      'Polícia Civil (Investigador / Escrivão)',
      'Polícias Militares (PM)',
      'Guardas Municipais (GCM)',
      'Polícia Penal & Força Integrada',
    ],
    recommendedBoards: ['CEBRASPE', 'FGV', 'VUNESP', 'FCC'],
    journalTitle: 'Boletim Tático de Concursos',
    journalEditionLabel: 'Edição Exclusiva • Segurança Pública & Penal',
    themeLabel: 'Azul Tático',
  },
  ti: {
    id: 'ti',
    name: 'TI, Dados & Perícia Digital',
    shortName: 'TI & Dados',
    tagline: 'Analista de TI, Perito Criminal de Informática, BACEN, SERPRO e Receita TI',
    description:
      'Arquitetura de software, segurança da informação, banco de dados, governança e engenharia de dados cobrados em nível sênior.',
    targetConcursos: [
      'Petrobras e Transpetro',
      'Banco do Brasil / Receita Federal',
      'Banco Central (BACEN)',
      'SERPRO / DATAPREV / Analista de TI',
      'Perito Criminal — Informática Forense',
    ],
    recommendedBoards: ['CEBRASPE', 'FGV', 'CESGRANRIO', 'FCC'],
    journalTitle: 'Caderno Técnico de Editais TI',
    journalEditionLabel: 'Edição Exclusiva • Engenharia, Dados & Governança',
    themeLabel: 'Teal Técnico',
  },
};

export const AREA_LIST: AreaMetadata[] = [
  AREA_CATALOG.direito,
  AREA_CATALOG.policial,
  AREA_CATALOG.ti,
];
