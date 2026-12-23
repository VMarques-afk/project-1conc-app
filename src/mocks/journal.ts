import type { AreaNewsArticle, StudyArea } from '../types/mvp.ts';

export const AREA_JOURNAL_ARTICLES: AreaNewsArticle[] = [
  // =========================================================================
  // DIREITO & TRIBUNAIS (Zero conteúdo de outras áreas)
  // =========================================================================
  {
    id: 'news-dir-1',
    area: 'direito',
    section: 'Jurisprudência',
    headline: 'STF consolida tese sobre modulação de efeitos em matéria tributária e administrativa',
    summary:
      'Plenário reforça critérios objetivos de segurança jurídica e interesse social excepcional para modulação em controle concentrado — ponto recorrente em provas da FGV e FCC.',
    body: [
      'O Supremo Tribunal Federal reafirmou que a modulação de efeitos prevista no art. 27 da Lei nº 9.868/1999 exige quórum qualificado de dois terços e fundamentação concreta sobre o impacto sistêmico da decisão.',
      'Para candidatos de Tribunais e Procuradorias, a banca tem cobrado a distinção entre eficácia erga omnes imediata e a preservação de atos administrativos praticados de boa-fé antes da publicação da ata de julgamento.',
    ],
    publishedAt: 'Hoje • 07:30',
    readTimeMinutes: 4,
    author: 'Redação Jurídica 1Conc',
    impactLevel: 'Alto Impacto',
    isLead: true,
    tags: ['STF', 'Controle de Constitucionalidade', 'FGV'],
  },
  {
    id: 'news-dir-2',
    area: 'direito',
    section: 'Bancas & Editais',
    headline: 'TRF da 4ª Região avança nos estudos para novo edital de Analista e Técnico Judiciário',
    summary:
      'Comissão interna mapeia vacâncias nas varas federais; histórico aponta forte peso em Processo Civil e Direito Administrativo.',
    body: [
      'Levantamento administrativo aponta necessidade de recomposição prioritária para a Área Judiciária nos próximos dois semestres.',
      'Recomenda-se antecipar a consolidação da Lei nº 14.133/2021 e das teses recentes do STJ sobre recursos repetitivos.',
    ],
    publishedAt: 'Ontem • 18:10',
    readTimeMinutes: 3,
    author: 'Radar de Tribunais',
    impactLevel: 'Monitoramento',
    tags: ['TRF', 'Analista Judiciário', 'Edital Previsto'],
  },
  {
    id: 'news-dir-3',
    area: 'direito',
    section: 'Legislação',
    headline: 'Atualização no CPC: contagem de prazos em processos eletrônicos ganha uniformização',
    summary:
      'Resolução do CNJ padroniza o Domicílio Judicial Eletrônico e impacta questões sobre citação e intimação tácita.',
    body: [
      'A regulamentação do Domicílio Judicial Eletrônico passou a figurar nos simulados mais recentes da FGV, especialmente quanto ao prazo de confirmação de leitura por pessoas jurídicas.',
    ],
    publishedAt: 'Há 2 dias',
    readTimeMinutes: 3,
    author: 'Núcleo de Legislação Viva',
    impactLevel: 'Alto Impacto',
    tags: ['CPC', 'CNJ', 'Prazos'],
  },
  {
    id: 'news-dir-4',
    area: 'direito',
    section: 'Tendências da Prova',
    headline: 'Como a FGV tem estruturado casos práticos de Improbidade após a Lei 14.230/2021',
    summary:
      'Análise de 120 questões recentes revela foco absoluto na exigência de dolo específico e no novo regime prescricional.',
    body: [
      'A banca deixou de cobrar a antiga modalidade culposa de lesão ao erário e agora testa nuances sobre prescrição intercorrente e celebração de ANPC.',
    ],
    publishedAt: 'Há 3 dias',
    readTimeMinutes: 5,
    author: 'Inteligência de Bancas',
    impactLevel: 'Análise',
    tags: ['Improbidade', 'Lei 14.230/21', 'FGV'],
  },

  // =========================================================================
  // CARREIRAS POLICIAIS (Zero conteúdo de outras áreas)
  // =========================================================================
  {
    id: 'news-pol-1',
    area: 'policial',
    section: 'Bancas & Editais',
    headline: 'Polícia Federal protocola novo pedido de recomposição de efetivo para Agente, Escrivão e Perito',
    summary:
      'Planejamento estratégico reforça demanda em fronteiras, crimes cibernéticos e delegacias fazendárias; CEBRASPE segue como referência de preparo.',
    body: [
      'O plano de expansão operacional prevê reforço gradual de quadros policiais com ênfase em investigação financeira e repressão a organizações criminosas.',
      'No preparo antecipado, o núcleo duro permanece concentrado em Contabilidade/TI básica, Direito Penal, Processo Penal e Legislação Extravagante.',
    ],
    publishedAt: 'Hoje • 08:00',
    readTimeMinutes: 4,
    author: 'Redação Tática 1Conc',
    impactLevel: 'Alto Impacto',
    isLead: true,
    tags: ['Polícia Federal', 'CEBRASPE', 'Efetivo'],
  },
  {
    id: 'news-pol-2',
    area: 'policial',
    section: 'Jurisprudência',
    headline: 'STJ reafirma requisitos para ingresso domiciliar sem mandado em crime permanente',
    summary:
      'Corte destaca necessidade de fundadas razões prévias devidamente justificadas — tema campeã de cobrança em provas policiais.',
    body: [
      'A simples denúncia anônima desacompanhada de diligências preliminares não autoriza o ingresso forçado em domicílio, mesmo em casos de tráfico de drogas.',
      'Atenção especial à gravação em áudio/vídeo do consentimento do morador nas decisões mais recentes da Sexta Turma.',
    ],
    publishedAt: 'Ontem • 16:40',
    readTimeMinutes: 4,
    author: 'Jurisprudência Criminal',
    impactLevel: 'Alto Impacto',
    tags: ['STJ', 'Inviolabilidade de Domicílio', 'Processo Penal'],
  },
  {
    id: 'news-pol-3',
    area: 'policial',
    section: 'Legislação',
    headline: 'Alterações na Lei de Execução Penal sobre saídas temporárias e progressão de regime',
    summary:
      'Pontos críticos para revisão imediata de quem presta Polícia Penal, PC e PF ainda neste semestre.',
    body: [
      'As mudanças legislativas na LEP exigem atenção redobrada quanto ao exame criminológico e às hipóteses restritas de saída temporária.',
    ],
    publishedAt: 'Há 2 dias',
    readTimeMinutes: 3,
    author: 'Núcleo de Legislação Viva',
    impactLevel: 'Alto Impacto',
    tags: ['LEP', 'Execução Penal', 'Atualização'],
  },
  {
    id: 'news-pol-4',
    area: 'policial',
    section: 'Tendências da Prova',
    headline: 'Gestão do risco na prova estilo Certo/Errado: quando deixar em branco salva sua classificação',
    summary:
      'Estudo estatístico mostra que chutes aleatórios acima de 12% da prova derrubam a nota líquida no CEBRASPE.',
    body: [
      'Treinar no modo prova blindado sem feedback imediato ajuda a calibrar a confiança real antes de marcar itens duvidosos.',
    ],
    publishedAt: 'Há 4 dias',
    readTimeMinutes: 5,
    author: 'Inteligência de Bancas',
    impactLevel: 'Análise',
    tags: ['CEBRASPE', 'Estratégia', 'Nota Líquida'],
  },

  // =========================================================================
  // TI & DADOS (Zero conteúdo de outras áreas)
  // =========================================================================
  {
    id: 'news-ti-1',
    area: 'ti',
    section: 'Bancas & Editais',
    headline: 'Editais de TI no Executivo e Tribunais ampliam cobrança de Engenharia de Dados e Segurança Cloud',
    summary:
      'Mapeamento de editais recentes mostra salto de 38% em questões sobre LGPD técnica, Zero Trust, Kubernetes e governança de IA.',
    body: [
      'Os concursos de tecnologia deixaram para trás a cobrança puramente decoreba de sintaxe e passaram a exigir leitura de arquiteturas distribuídas, pipelines ETL/ELT e modelagem de segurança.',
      'Candidatos que combinam prática em bancos relacionais/NoSQL com fundamentos de redes e OWASP têm apresentado maior salto de pontuação líquida.',
    ],
    publishedAt: 'Hoje • 07:45',
    readTimeMinutes: 4,
    author: 'Redação Engenharia & Dados 1Conc',
    impactLevel: 'Alto Impacto',
    isLead: true,
    tags: ['Cloud', 'Engenharia de Dados', 'Zero Trust'],
  },
  {
    id: 'news-ti-2',
    area: 'ti',
    section: 'Legislação',
    headline: 'ANPD publica novas diretrizes técnicas sobre incidentes de segurança e encarregado de dados',
    summary:
      'Prazos de comunicação de incidentes e critérios de anonimização entram na mira de CEBRASPE, FGV e CESGRANRIO.',
    body: [
      'O regulamento reforça prazos objetivos em dias úteis para comunicação de incidentes relevantes à ANPD e aos titulares afetados.',
    ],
    publishedAt: 'Ontem • 19:05',
    readTimeMinutes: 3,
    author: 'Núcleo de Governança TI',
    impactLevel: 'Alto Impacto',
    tags: ['LGPD', 'ANPD', 'Segurança'],
  },
  {
    id: 'news-ti-3',
    area: 'ti',
    section: 'Tendências da Prova',
    headline: 'PostgreSQL, otimização de queries e MVCC lideram o bloco de Banco de Dados em 2026',
    summary:
      'Bancas intensificam questões práticas sobre planos de execução (EXPLAIN ANALYZE), índices parciais e fenômenos de concorrência.',
    body: [
      'Dominar phantom read, non-repeatable read e níveis de isolamento SQL-92 garante pontos seguros nas provas de nível sênior.',
    ],
    publishedAt: 'Há 2 dias',
    readTimeMinutes: 4,
    author: 'Inteligência de Bancas TI',
    impactLevel: 'Análise',
    tags: ['SQL', 'PostgreSQL', 'MVCC'],
  },
  {
    id: 'news-ti-4',
    area: 'ti',
    section: 'Bancas & Editais',
    headline: 'Guia rápido: diferenças entre COBIT 2019, ITIL 4 e PMBOK 7 nas provas federais',
    summary:
      'Como não cair nas armadilhas semânticas entre governança corporativa de TI e gerenciamento de serviços.',
    body: [
      'As bancas exploram o contraste entre os domínios EDM (governança) e PBRM/APO/BAI/DSS/MEA (gestão) no COBIT 2019.',
    ],
    publishedAt: 'Há 3 dias',
    readTimeMinutes: 4,
    author: 'Redação Engenharia & Dados 1Conc',
    impactLevel: 'Monitoramento',
    tags: ['COBIT 2019', 'ITIL 4', 'Governança'],
  },
];

/**
 * Filtro estrito por área: garante ZERO vazamento de notícias de outras áreas.
 */
export function getStrictJournalByArea(area: StudyArea): AreaNewsArticle[] {
  return AREA_JOURNAL_ARTICLES.filter((article) => article.area === area);
}
