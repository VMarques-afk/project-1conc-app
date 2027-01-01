import type { StudyArea } from '../types/mvp.ts';

export type FigureId = 'justica' | 'rodovia' | 'digital' | 'banco' | 'rede';

/**
 * Cenários da landing page. Para incluir um concurso, acrescente um item em SCENARIOS: a página,
 * o link direto (/?concurso=id) e a sugestão de área no cadastro passam a valer sozinhos.
 */
export interface Scenario {
  /** Usado no link direto. */
  id: string;
  label: string;
  /** Área do sistema sugerida no cadastro; `null` enquanto não houver conteúdo ("Em breve"). */
  area: StudyArea | null;
  figure: FigureId;
  /** Foto opcional de fundo (WebP, até 200 KB). A página não depende dela. */
  photo?: string;
  /** Precisam ser cores em hexadecimal, para a transição funcionar. */
  colors: {
    bg: string;
    deep: string;
    glow: string;
    /** Cor de destaque, clara: também é o fundo do botão, com texto escuro. */
    accent: string;
    accent2: string;
  };
  title: [plain: string, highlighted: string];
  promise: string;
  boards: string[];
  subjects: string[];
  question: { subject: string; text: string; options: string[] };
  plan: [string, string, string];
  chapter: string;
  card: { front: string; back: string };
  /** Tipos de assunto do jornal, nunca manchetes inventadas. */
  journal: [string, string, string];
  review: { subject: string; mistake: string; action: string };
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'tribunais',
    label: 'Tribunais e OAB',
    area: 'direito',
    figure: 'justica',
    colors: {
      bg: '#12060a',
      deep: '#31101b',
      glow: '#b0324c',
      accent: '#ecca94',
      accent2: '#f29aa9',
    },
    title: ['Estude Direito', 'com direção.'],
    promise:
      'Um plano até o dia da prova, capítulos que explicam de novo quando você erra e questões no estilo da sua banca.',
    boards: ['FGV', 'FCC', 'CEBRASPE', 'VUNESP'],
    subjects: [
      'Direito Constitucional',
      'Direito Administrativo',
      'Processo Civil',
      'Ética da OAB',
    ],
    question: {
      subject: 'Direito Administrativo',
      text: 'Segundo a Constituição, o prazo de validade do concurso público é de até:',
      options: [
        'um ano, sem prorrogação.',
        'dois anos, prorrogável uma vez, por igual período.',
        'quatro anos, prorrogável uma vez.',
      ],
    },
    plan: ['Direito Constitucional', 'Direito Administrativo', 'Processo Civil'],
    chapter: 'Direitos e garantias fundamentais',
    card: {
      front: 'Quem julga mandado de segurança contra ato do Presidente da República?',
      back: 'O Supremo Tribunal Federal (Constituição, art. 102, I, d).',
    },
    journal: [
      'Mudanças na Constituição e nos códigos',
      'Concursos de tribunais e procuradorias',
      'Decisões que mudam o estudo',
    ],
    review: {
      subject: 'Direito Constitucional',
      mistake: 'Confundiu a competência do STF com a do STJ.',
      action: 'Rever os artigos 102 e 105 da Constituição.',
    },
  },
  {
    id: 'prf',
    label: 'PRF',
    area: 'policial',
    figure: 'rodovia',
    colors: {
      bg: '#040916',
      deep: '#0c2147',
      glow: '#2b62d9',
      accent: '#ffc46b',
      accent2: '#94bcff',
    },
    title: ['A estrada é longa.', 'Vá com um plano.'],
    promise:
      'Saiba o que estudar em cada dia até a prova, treine no estilo da banca e transforme cada erro em revisão.',
    boards: ['CEBRASPE'],
    subjects: ['Legislação de Trânsito', 'Direito Penal', 'Língua Portuguesa', 'Raciocínio Lógico'],
    question: {
      subject: 'Legislação de Trânsito',
      text: 'Julgue o item: dirigir sob a influência de álcool é infração de natureza gravíssima.',
      options: ['Certo', 'Errado'],
    },
    plan: ['Legislação de Trânsito', 'Língua Portuguesa', 'Direito Penal'],
    chapter: 'Infrações e penalidades no CTB',
    card: {
      front:
        'Por quanto tempo fica suspenso o direito de dirigir de quem dirige sob efeito de álcool?',
      back: 'Por 12 meses, além da multa multiplicada por dez (CTB, art. 165).',
    },
    journal: [
      'Mudanças no Código de Trânsito',
      'Concursos da segurança pública',
      'Segurança nas estradas',
    ],
    review: {
      subject: 'Legislação de Trânsito',
      mistake: 'Trocou infração grave por gravíssima.',
      action: 'Rever a tabela de infrações e refazer as questões.',
    },
  },
  {
    id: 'pf-pc',
    label: 'PF e Polícia Civil',
    area: 'policial',
    figure: 'digital',
    colors: {
      bg: '#031016',
      deep: '#0b3040',
      glow: '#1f87a6',
      accent: '#dbe7ee',
      accent2: '#7fcbe0',
    },
    title: ['Ligue os pontos', 'entre o edital e a prova.'],
    promise:
      'O 1Conc organiza o edital em uma trilha, mostra onde você erra e traz o assunto de volta na hora de revisar.',
    boards: ['CEBRASPE', 'FGV', 'VUNESP'],
    subjects: ['Direito Penal', 'Processo Penal', 'Informática', 'Raciocínio Lógico'],
    question: {
      subject: 'Processo Penal',
      text: 'Julgue o item: o inquérito policial é indispensável para o oferecimento da denúncia.',
      options: ['Certo', 'Errado'],
    },
    plan: ['Processo Penal', 'Direito Penal', 'Informática'],
    chapter: 'Inquérito policial',
    card: {
      front: 'Pela regra geral do CPP, qual é o prazo do inquérito com o investigado preso?',
      back: '10 dias. Com o investigado solto, são 30 dias (CPP, art. 10).',
    },
    journal: [
      'Mudanças nas leis penais',
      'Concursos das polícias',
      'Investigação e segurança pública',
    ],
    review: {
      subject: 'Processo Penal',
      mistake: 'Tratou o inquérito como etapa obrigatória.',
      action: 'Rever as características do inquérito policial.',
    },
  },
  {
    id: 'bancario',
    label: 'Bancário',
    area: null,
    figure: 'banco',
    colors: {
      bg: '#03100a',
      deep: '#0c3321',
      glow: '#22935f',
      accent: '#ecd48f',
      accent2: '#86dbaf',
    },
    title: ['Carreiras bancárias:', 'em breve por aqui.'],
    promise:
      'Ainda estamos preparando esta área. Abaixo, você vê como o estudo funciona, com exemplos do mundo bancário.',
    boards: ['CESGRANRIO', 'CEBRASPE'],
    subjects: [
      'Conhecimentos Bancários',
      'Matemática Financeira',
      'Vendas e Atendimento',
      'Português',
    ],
    question: {
      subject: 'Matemática Financeira',
      text: 'No regime de juros compostos, os juros de cada período são calculados sobre:',
      options: [
        'somente o capital inicial.',
        'o valor acumulado até o período anterior.',
        'somente a última parcela paga.',
      ],
    },
    plan: ['Conhecimentos Bancários', 'Matemática Financeira', 'Português'],
    chapter: 'Juros simples e compostos',
    card: {
      front: 'O que é a taxa Selic?',
      back: 'A taxa básica de juros da economia. A meta é definida pelo Copom, do Banco Central.',
    },
    journal: [
      'Regras do sistema financeiro',
      'Concursos de bancos públicos',
      'Juros, crédito e economia',
    ],
    review: {
      subject: 'Matemática Financeira',
      mistake: 'Usou juros simples em um caso de juros compostos.',
      action: 'Rever a diferença e refazer as contas.',
    },
  },
  {
    id: 'ti',
    label: 'TI e Dados',
    area: 'ti',
    figure: 'rede',
    colors: {
      bg: '#021011',
      deep: '#073538',
      glow: '#0fa39b',
      accent: '#7ceafa',
      accent2: '#6ee7c8',
    },
    title: ['Todo o edital', 'em uma só rede.'],
    promise:
      'De banco de dados a segurança: uma trilha organizada, com explicação, questões e revisão no lugar certo.',
    boards: ['CEBRASPE', 'FGV', 'CESGRANRIO', 'FCC'],
    subjects: ['Banco de Dados', 'Segurança da Informação', 'Redes', 'Engenharia de Software'],
    question: {
      subject: 'Banco de Dados',
      text: 'Em SQL, qual cláusula combina linhas de duas tabelas por uma coluna em comum?',
      options: ['GROUP BY', 'JOIN', 'ORDER BY'],
    },
    plan: ['Banco de Dados', 'Redes', 'Segurança da Informação'],
    chapter: 'Modelo relacional e SQL',
    card: {
      front: 'O que a chave primária garante?',
      back: 'Que cada linha da tabela seja única e possa ser identificada.',
    },
    journal: [
      'Leis de dados e tecnologia',
      'Concursos de TI',
      'Segurança digital no setor público',
    ],
    review: {
      subject: 'Banco de Dados',
      mistake: 'Confundiu chave primária com chave estrangeira.',
      action: 'Rever as chaves no modelo relacional.',
    },
  },
];

export const DEFAULT_SCENARIO = SCENARIOS[0];

export const findScenario = (id: string | null) => SCENARIOS.find((s) => s.id === id);
