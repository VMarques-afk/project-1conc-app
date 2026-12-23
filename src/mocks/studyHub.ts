import type {
  EditalItem,
  ErrorNotebookEntry,
  StudyArea,
  StudyMaterialItem,
} from '../types/mvp.ts';

export const MOCK_EDITAIS: EditalItem[] = [
  // Direito
  {
    id: 'ed-dir-1',
    area: 'direito',
    organ: 'TRF — Tribunal Regional Federal',
    role: 'Analista Judiciário — Área Judiciária',
    board: 'FGV',
    status: 'Aberto',
    vacancies: '45 imediatas + CR',
    salary: 'R$ 13.994,78',
    examDate: '18/04/2027',
    syllabusCoveragePercent: 64,
    keySubjects: ['Constitucional', 'Administrativo', 'Processo Civil', 'Penal'],
  },
  {
    id: 'ed-dir-2',
    area: 'direito',
    organ: 'MPU — Ministério Público da União',
    role: 'Analista do MPU — Direito',
    board: 'FGV',
    status: 'Autorizado',
    vacancies: '120 + CR',
    salary: 'R$ 14.852,66',
    examDate: 'Previsto 2º Sem.',
    syllabusCoveragePercent: 48,
    keySubjects: ['Constitucional', 'Administrativo', 'Processo Penal', 'Direitos Humanos'],
  },
  {
    id: 'ed-dir-3',
    area: 'direito',
    organ: 'TJSP — Tribunal de Justiça',
    role: 'Escrevente / Assistente Jurídico',
    board: 'VUNESP',
    status: 'Previsto',
    vacancies: '300 + CR',
    salary: 'R$ 6.840,00',
    examDate: 'Em definição',
    syllabusCoveragePercent: 72,
    keySubjects: ['Normas da Corregedoria', 'Processo Civil', 'Penal', 'Português'],
  },

  // Policial
  {
    id: 'ed-pol-1',
    area: 'policial',
    organ: 'Polícia Federal (PF)',
    role: 'Agente de Polícia Federal',
    board: 'CEBRASPE',
    status: 'Autorizado',
    vacancies: '500 + CR',
    salary: 'R$ 14.164,81',
    examDate: 'Previsto 2027',
    syllabusCoveragePercent: 58,
    keySubjects: ['Penal', 'Processo Penal', 'Contabilidade', 'Informática'],
  },
  {
    id: 'ed-pol-2',
    area: 'policial',
    organ: 'Polícia Civil Estadual',
    role: 'Investigador & Escrivão de Polícia',
    board: 'FGV',
    status: 'Aberto',
    vacancies: '280 imediatas',
    salary: 'R$ 9.420,00',
    examDate: '09/05/2027',
    syllabusCoveragePercent: 71,
    keySubjects: ['Legislação Extravagante', 'Processo Penal', 'Criminologia', 'Medicina Legal'],
  },
  {
    id: 'ed-pol-3',
    area: 'policial',
    organ: 'Polícia Rodoviária Federal (PRF)',
    role: 'Policial Rodoviário Federal',
    board: 'CEBRASPE',
    status: 'Previsto',
    vacancies: '400 + CR',
    salary: 'R$ 11.670,95',
    examDate: 'Em planejamento',
    syllabusCoveragePercent: 43,
    keySubjects: ['CTB & Resoluções CONTRAN', 'Constitucional', 'Física Aplicada', 'Direitos Humanos'],
  },

  // TI
  {
    id: 'ed-ti-1',
    area: 'ti',
    organ: 'SERPRO — Serviço Federal de Processamento de Dados',
    role: 'Analista de Tecnologia da Informação',
    board: 'CEBRASPE',
    status: 'Aberto',
    vacancies: '180 + CR',
    salary: 'R$ 11.890,00',
    examDate: '25/04/2027',
    syllabusCoveragePercent: 67,
    keySubjects: ['Engenharia de Software', 'Banco de Dados', 'Segurança', 'Cloud & DevOps'],
  },
  {
    id: 'ed-ti-2',
    area: 'ti',
    organ: 'TCU — Tribunal de Contas da União',
    role: 'Auditor Federal — Especialidade TI',
    board: 'FGV',
    status: 'Autorizado',
    vacancies: '40 + CR',
    salary: 'R$ 24.480,00',
    examDate: 'Previsto 2º Sem.',
    syllabusCoveragePercent: 45,
    keySubjects: ['Governança de TI', 'Engenharia de Dados', 'Auditoria de Sistemas', 'Segurança'],
  },
  {
    id: 'ed-ti-3',
    area: 'ti',
    organ: 'BACEN — Banco Central',
    role: 'Analista — Tecnologia da Informação',
    board: 'CEBRASPE',
    status: 'Previsto',
    vacancies: '50 + CR',
    salary: 'R$ 21.620,00',
    examDate: 'Em definição',
    syllabusCoveragePercent: 52,
    keySubjects: ['Arquitetura Distribuída', 'Criptografia', 'Machine Learning', 'Redes'],
  },
];

export const MOCK_MATERIALS: StudyMaterialItem[] = [
  // Direito
  {
    id: 'mat-dir-1',
    area: 'direito',
    title: 'Mapa Mental: Efeitos das Decisões em ADI, ADC e ADPF',
    subject: 'Direito Constitucional',
    type: 'Mapa Mental',
    readTime: '6 min',
    updatedAt: 'Atualizado ontem',
    priority: 'Alta',
    excerpt: 'Quadro visual de efeito vinculante, modulação de 2/3 e reclamação constitucional no STF.',
  },
  {
    id: 'mat-dir-2',
    area: 'direito',
    title: 'Resumo Cirúrgico: Modalidades e Licitações na Lei 14.133/2021',
    subject: 'Direito Administrativo',
    type: 'Resumo Cirúrgico',
    readTime: '11 min',
    updatedAt: 'Atualizado há 2 dias',
    priority: 'Alta',
    excerpt: 'Tabela comparativa direta das 5 modalidades, critérios de julgamento e diálogo competitivo.',
  },
  {
    id: 'mat-dir-3',
    area: 'direito',
    title: 'Lei Esquematizada: Tutelas Provisórias no CPC (Arts. 294 a 311)',
    subject: 'Direito Processual Civil',
    type: 'Lei Esquematizada',
    readTime: '9 min',
    updatedAt: 'Atualizado esta semana',
    priority: 'Revisão',
    excerpt: 'Fluxograma de estabilização da tutela antecipada antecedente e hipóteses de tutela de evidência.',
  },

  // Policial
  {
    id: 'mat-pol-1',
    area: 'policial',
    title: 'Mapa Mental: Características do Inquérito Policial e SV 14',
    subject: 'Direito Processual Penal',
    type: 'Mapa Mental',
    readTime: '7 min',
    updatedAt: 'Atualizado ontem',
    priority: 'Alta',
    excerpt: 'Inquisitividade, indisponibilidade, sigilo externo e limites do acesso do advogado aos autos.',
  },
  {
    id: 'mat-pol-2',
    area: 'policial',
    title: 'Caderno de Jurisprudência: Lei de Drogas para Carreiras Policiais',
    subject: 'Legislação Extravagante',
    type: 'Caderno de Jurisprudência',
    readTime: '12 min',
    updatedAt: 'Atualizado há 2 dias',
    priority: 'Alta',
    excerpt: 'Tráfico privilegiado, ingresso domiciliar e apreensão de valores segundo STF e STJ.',
  },
  {
    id: 'mat-pol-3',
    area: 'policial',
    title: 'Resumo Cirúrgico: Lei de Abuso de Autoridade (Lei 13.869/2019)',
    subject: 'Legislação Extravagante',
    type: 'Resumo Cirúrgico',
    readTime: '8 min',
    updatedAt: 'Atualizado esta semana',
    priority: 'Revisão',
    excerpt: 'Dolo específico, efeitos da condenação e condutas mais cobradas pelo CEBRASPE.',
  },

  // TI
  {
    id: 'mat-ti-1',
    area: 'ti',
    title: 'Resumo Cirúrgico: Transações ACID, Níveis de Isolamento e MVCC',
    subject: 'Banco de Dados',
    type: 'Resumo Cirúrgico',
    readTime: '9 min',
    updatedAt: 'Atualizado ontem',
    priority: 'Alta',
    excerpt: 'Matriz completa de Dirty Read, Non-Repeatable Read, Phantom Read e Write-Ahead Logging.',
  },
  {
    id: 'mat-ti-2',
    area: 'ti',
    title: 'Mapa Mental: Criptografia Simétrica, Assimétrica e ICP-Brasil',
    subject: 'Segurança da Informação',
    type: 'Mapa Mental',
    readTime: '7 min',
    updatedAt: 'Atualizado há 2 dias',
    priority: 'Alta',
    excerpt: 'Fluxo de assinatura digital, envelope digital, TLS 1.3 e papéis de AC/AR na ICP-Brasil.',
  },
  {
    id: 'mat-ti-3',
    area: 'ti',
    title: 'Resumo Cirúrgico: Padrões de Resiliência e OWASP Top 10',
    subject: 'Engenharia de Software',
    type: 'Resumo Cirúrgico',
    readTime: '10 min',
    updatedAt: 'Atualizado esta semana',
    priority: 'Revisão',
    excerpt: 'Circuit Breaker, Bulkhead, IDOR / Broken Access Control e defesa com RLS.',
  },
];

export const MOCK_ERROR_NOTEBOOK: ErrorNotebookEntry[] = [
  // Direito
  {
    id: 'err-dir-1',
    area: 'direito',
    subject: 'Direito Constitucional',
    topic: 'Controle Concentrado — Efeito Vinculante',
    board: 'FGV',
    errorType: 'Pegadinha de Banca',
    status: 'Crítico',
    lastMissedAt: 'Há 2 dias',
    questionExcerpt: 'A decisão definitiva em ADI vincula o Poder Legislativo em sua função típica de legislar...',
    correctionGuide: 'Lembre-se: o efeito vinculante NÃO atinge o Legislativo na função típica (evita fossilização constitucional).',
    nextReviewLabel: 'Revisar hoje',
  },
  {
    id: 'err-dir-2',
    area: 'direito',
    subject: 'Direito Administrativo',
    topic: 'Nova Lei de Licitações — Diálogo Competitivo',
    board: 'FGV',
    errorType: 'Lacuna Conceitual',
    status: 'Em Revisão',
    lastMissedAt: 'Há 4 dias',
    questionExcerpt: 'Modalidade destinada a soluções inovadoras com diálogo prévio entre Administração e licitantes...',
    correctionGuide: 'Fixe as 5 modalidades atuais (art. 28 da Lei 14.133/21) e exclua definitivamente Convite e Tomada de Preços.',
    nextReviewLabel: 'Em 2 dias',
  },

  // Policial
  {
    id: 'err-pol-1',
    area: 'policial',
    subject: 'Direito Processual Penal',
    topic: 'Prisão Preventiva de Ofício (Pacote Anticrime)',
    board: 'CEBRASPE',
    errorType: 'Pegadinha de Banca',
    status: 'Crítico',
    lastMissedAt: 'Há 1 dia',
    questionExcerpt: 'Na audiência de custódia, o juiz pode converter de ofício o flagrante em prisão preventiva...',
    correctionGuide: 'Após a Lei 13.964/2019, o juiz depende de requerimento do MP/querelante/assistente ou representação da autoridade policial.',
    nextReviewLabel: 'Revisar hoje',
  },
  {
    id: 'err-pol-2',
    area: 'policial',
    subject: 'Direito Penal',
    topic: 'Concussão vs. Corrupção Passiva',
    board: 'CEBRASPE',
    errorType: 'Leitura Apressada',
    status: 'Em Revisão',
    lastMissedAt: 'Há 3 dias',
    questionExcerpt: 'Servidor que exige vantagem indevida em razão da função incorre em corrupção passiva...',
    correctionGuide: 'Verbo EXIGIR sempre leva à Concussão (art. 316). SOLICITAR/RECEBER/ACEITAR leva à Corrupção Passiva (art. 317).',
    nextReviewLabel: 'Em 3 dias',
  },

  // TI
  {
    id: 'err-ti-1',
    area: 'ti',
    subject: 'Redes & Cloud',
    topic: 'Idempotência de Métodos HTTP (RFC 9110)',
    board: 'CESGRANRIO',
    errorType: 'Lacuna Conceitual',
    status: 'Crítico',
    lastMissedAt: 'Há 1 dia',
    questionExcerpt: 'Os métodos POST e PUT são ambos idempotentes segundo a especificação HTTP...',
    correctionGuide: 'POST não é idempotente. PUT e DELETE são idempotentes (repetir a requisição mantém o estado final do recurso).',
    nextReviewLabel: 'Revisar hoje',
  },
  {
    id: 'err-ti-2',
    area: 'ti',
    subject: 'Segurança da Informação',
    topic: 'Assinatura Digital vs. Confidencialidade',
    board: 'CEBRASPE',
    errorType: 'Pegadinha de Banca',
    status: 'Em Revisão',
    lastMissedAt: 'Há 5 dias',
    questionExcerpt: 'Para assinar digitalmente um documento, o remetente cifra o resumo com a chave pública do destinatário...',
    correctionGuide: 'Assinatura = hash cifrado com a CHAVE PRIVADA do remetente. Confidencialidade = chave pública do destinatário.',
    nextReviewLabel: 'Em 2 dias',
  },
];

export interface SubjectEvolutionMetric {
  subject: string;
  masteryPercent: number;
  questionsSolved: number;
  trend: string;
}

export const MOCK_EVOLUTION_BY_AREA: Record<StudyArea, SubjectEvolutionMetric[]> = {
  direito: [
    { subject: 'Direito Constitucional', masteryPercent: 81, questionsSolved: 142, trend: '+6%' },
    { subject: 'Direito Administrativo', masteryPercent: 74, questionsSolved: 118, trend: '+4%' },
    { subject: 'Direito Processual Civil', masteryPercent: 63, questionsSolved: 84, trend: '+9%' },
    { subject: 'Direito Penal & Legislação', masteryPercent: 58, questionsSolved: 61, trend: '+2%' },
  ],
  policial: [
    { subject: 'Direito Processual Penal', masteryPercent: 79, questionsSolved: 164, trend: '+7%' },
    { subject: 'Direito Penal', masteryPercent: 75, questionsSolved: 148, trend: '+5%' },
    { subject: 'Legislação Extravagante', masteryPercent: 68, questionsSolved: 109, trend: '+8%' },
    { subject: 'Direito Constitucional', masteryPercent: 83, questionsSolved: 96, trend: '+3%' },
  ],
  ti: [
    { subject: 'Banco de Dados & SQL', masteryPercent: 84, questionsSolved: 138, trend: '+5%' },
    { subject: 'Engenharia de Software', masteryPercent: 76, questionsSolved: 121, trend: '+6%' },
    { subject: 'Segurança da Informação', masteryPercent: 71, questionsSolved: 94, trend: '+10%' },
    { subject: 'Redes, Cloud & Governança', masteryPercent: 62, questionsSolved: 73, trend: '+4%' },
  ],
};

export function getEditaisByArea(area: StudyArea): EditalItem[] {
  return MOCK_EDITAIS.filter((item) => item.area === area);
}

export function getMaterialsByArea(area: StudyArea): StudyMaterialItem[] {
  return MOCK_MATERIALS.filter((item) => item.area === area);
}

export function getErrorNotebookByArea(area: StudyArea): ErrorNotebookEntry[] {
  return MOCK_ERROR_NOTEBOOK.filter((item) => item.area === area);
}
