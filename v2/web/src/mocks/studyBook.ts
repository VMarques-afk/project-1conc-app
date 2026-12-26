import type { StudyArea } from '../types/mvp.ts';

export type BookLevel = 'Iniciante' | 'Intermediário' | 'Avançado';
export type BookGroup = 'base' | 'especifica';

export interface StudyBookTopic {
  id: string;
  title: string;
  level: BookLevel;
  readTime: string;
  summary: string;
  keyPoints: string[];
  studyTip: string;
}

export interface StudyBookSubject {
  id: string;
  name: string;
  group: BookGroup;
  area?: StudyArea; // undefined = disponível para todas as áreas (base / ensino médio)
  tagline: string;
  chapters: Array<{
    id: string;
    title: string;
    topics: StudyBookTopic[];
  }>;
}

export const STUDY_BOOK_SUBJECTS: StudyBookSubject[] = [
  // =========================================================================
  // BASE & ENSINO MÉDIO (DISPONÍVEIS PARA TODAS AS ÁREAS)
  // =========================================================================
  {
    id: 'portugues',
    name: 'Língua Portuguesa',
    group: 'base',
    tagline: 'Gramática, interpretação de texto e reescrita no padrão das bancas.',
    chapters: [
      {
        id: 'pt-interpretacao',
        title: 'Leitura e Interpretação',
        topics: [
          {
            id: 'pt-t1',
            title: 'Compreensão vs. Interpretação de Texto',
            level: 'Iniciante',
            readTime: '6 min',
            summary: 'Diferencie o que está escrito literalmente no texto daquilo que pode ser inferido sem extrapolar.',
            keyPoints: [
              'Compreensão cobra dados explícitos ("Segundo o texto...").',
              'Interpretação pede dedução lógica sustentada por pistas do autor.',
              'Desconfie de alternativas com palavras absolutas: sempre, nunca, apenas.',
            ],
            studyTip: 'Antes de marcar, aponte no parágrafo a frase que confirma sua escolha.',
          },
          {
            id: 'pt-t2',
            title: 'Coesão, Coerência e Conectivos',
            level: 'Intermediário',
            readTime: '8 min',
            summary: 'Entenda como conjunções e pronomes ligam ideias e mudam o sentido de uma frase.',
            keyPoints: [
              'Adversativas/Concessivas: mas, porém, contudo, embora, conquanto.',
              'Causais vs. Conclusivas: porque, já que (causa) vs. portanto, logo (conclusão).',
              'Retomadas anafóricas com "esse/essa" e "aquele/aquela".',
            ],
            studyTip: 'Troque o conectivo por um equivalente para testar se o sentido se mantém.',
          },
        ],
      },
      {
        id: 'pt-gramatica',
        title: 'Gramática Essencial',
        topics: [
          {
            id: 'pt-t3',
            title: 'Concordância Verbal e Nominal',
            level: 'Intermediário',
            readTime: '9 min',
            summary: 'Regras práticas para acertar sujeito composto, voz passiva sintética e verbos impessoais.',
            keyPoints: [
              'Haver (sentido de existir) e fazer (tempo decorrido) ficam no singular.',
              'Verbo transitivo direto + "se" (VTD + se) concorda com o sujeito paciente.',
              'Substantivo + adjetivo posposto concorda com o mais próximo ou com todos.',
            ],
            studyTip: 'Encontre sempre o núcleo do sujeito antes de olhar o verbo.',
          },
          {
            id: 'pt-t4',
            title: 'Regência Verbal e Uso da Crase',
            level: 'Avançado',
            readTime: '10 min',
            summary: 'Domine a fusão da preposição "a" com o artigo feminino e os casos proibidos.',
            keyPoints: [
              'Crase proibida antes de verbo, palavra masculina e pronomes em geral.',
              'Regra prática: troque a palavra feminina por masculina; se virar "ao", há crase.',
              'Verbos clássicos: assistir (ver = a), visar (objetivar = a), preferir (algo a outro).',
            ],
            studyTip: 'Memorize primeiro os casos proibidos — eles eliminam metade das pegadinhas.',
          },
        ],
      },
    ],
  },
  {
    id: 'matematica',
    name: 'Matemática',
    group: 'base',
    tagline: 'Da aritmética básica até funções, estatística e probabilidade.',
    chapters: [
      {
        id: 'mat-basica',
        title: 'Fundamentos do Ensino Médio',
        topics: [
          {
            id: 'mat-t1',
            title: 'Frações, Razão, Proporção e Regra de Três',
            level: 'Iniciante',
            readTime: '7 min',
            summary: 'Base numérica essencial para resolver problemas do dia a dia e questões rápidas.',
            keyPoints: [
              'Grandezas diretamente proporcionais crescem juntas; inversamente variam ao contrário.',
              'Simplifique frações antes de multiplicar para evitar contas grandes.',
              'Regra de três composta: compare cada grandeza com a que tem a incógnita.',
            ],
            studyTip: 'Escreva as unidades (km, h, pessoas) em cada coluna para não inverter.',
          },
          {
            id: 'mat-t2',
            title: 'Porcentagem e Juros Simples / Compostos',
            level: 'Iniciante',
            readTime: '8 min',
            summary: 'Cálculos de aumento, desconto sucessivo e evolução de capital no tempo.',
            keyPoints: [
              'Aumento de 10% = multiplicar por 1,10; desconto de 15% = multiplicar por 0,85.',
              'Aumentos sucessivos não se somam diretamente: multiplique os fatores.',
              'Juros simples crescem linearmente; compostos incidem sobre o montante.',
            ],
            studyTip: 'Treine converter porcentagens comuns (5%, 10%, 20%, 25%) mentalmente.',
          },
        ],
      },
      {
        id: 'mat-avancada',
        title: 'Álgebra, Geometria e Dados',
        topics: [
          {
            id: 'mat-t3',
            title: 'Funções de 1º e 2º Grau',
            level: 'Intermediário',
            readTime: '10 min',
            summary: 'Interpretação de gráficos, raízes, vértice de parábola e problemas de máximo/mínimo.',
            keyPoints: [
              '1º grau: f(x) = ax + b (taxa de variação constante "a").',
              '2º grau: vértice dá o ponto de máximo ou mínimo da função.',
              'O sinal de "a" define se a reta sobe/desce ou a concavidade da parábola.',
            ],
            studyTip: 'Sempre identifique o que representam os eixos x e y no enunciado.',
          },
          {
            id: 'mat-t4',
            title: 'Análise Combinatória e Probabilidade',
            level: 'Avançado',
            readTime: '11 min',
            summary: 'Quando a ordem importa (arranjo/permutação) e quando não importa (combinação).',
            keyPoints: [
              'Princípio multiplicativo: multiplique as escolhas independentes.',
              'Ordem importa = Arranjo; ordem não importa = Combinação.',
              'Probabilidade = casos favoráveis divididos pelo total de casos possíveis.',
            ],
            studyTip: 'Faça um teste com 2 elementos: trocar A e B muda o grupo? Se sim, a ordem importa.',
          },
        ],
      },
    ],
  },
  {
    id: 'raciocinio-logico',
    name: 'Raciocínio Lógico',
    group: 'base',
    tagline: 'Proposições, tabela-verdade, equivalências e argumentos.',
    chapters: [
      {
        id: 'rlm-base',
        title: 'Lógica Proposicional',
        topics: [
          {
            id: 'rlm-t1',
            title: 'Proposições, Conectivos e Tabela-Verdade',
            level: 'Iniciante',
            readTime: '7 min',
            summary: 'Saiba o que é proposição lógica e quando "e", "ou" e "se... então" são verdadeiros.',
            keyPoints: [
              'Perguntas, exclamações e ordens não são proposições.',
              'Conjunção (e): só é verdadeira se ambas forem verdadeiras.',
              'Condicional (se P, então Q): só é falsa no caso "V → F".',
            ],
            studyTip: 'Memorize a exceção de cada conectivo em vez de decorar toda a tabela.',
          },
          {
            id: 'rlm-t2',
            title: 'Negação e Equivalências Lógicas',
            level: 'Intermediário',
            readTime: '9 min',
            summary: 'Transformações mais cobradas em provas de lógica e concursos.',
            keyPoints: [
              'Leis de De Morgan: negar "e" vira "ou" negando as duas partes (e vice-versa).',
              'Negação de "P → Q" é "P e não Q".',
              'Equivalências de "P → Q": contrapositiva (~Q → ~P) e "~P ou Q".',
            ],
            studyTip: 'Resolva por etapas: primeiro isole P e Q, depois aplique a regra.',
          },
        ],
      },
    ],
  },
  {
    id: 'redacao-base',
    name: 'Redação e Escrita',
    group: 'base',
    tagline: 'Estrutura dissertativa, argumentação, coesão e clareza.',
    chapters: [
      {
        id: 'red-estrutura',
        title: 'Texto Dissertativo-Argumentativo',
        topics: [
          {
            id: 'red-t1',
            title: 'Introdução, Tese e Planejamento',
            level: 'Iniciante',
            readTime: '6 min',
            summary: 'Como abrir o texto com contexto claro e apresentar os dois eixos do desenvolvimento.',
            keyPoints: [
              'Contextualize o tema em 1 ou 2 frases curtas.',
              'Apresente uma tese objetiva respondendo ao recorte pedido.',
              'Antecipe dois argumentos que serão detalhados nos parágrafos seguintes.',
            ],
            studyTip: 'Gaste 5 minutos fazendo um esqueleto antes de escrever a primeira linha.',
          },
          {
            id: 'red-t2',
            title: 'Desenvolvimento Argumentativo e Conclusão',
            level: 'Intermediário',
            readTime: '8 min',
            summary: 'Sustente cada parágrafo com repertório relevante e feche com síntese coerente.',
            keyPoints: [
              'Cada parágrafo deve defender apenas uma ideia principal.',
              'Conecte causa, consequência e exemplo concreto.',
              'Evite abrir argumentos novos no parágrafo de conclusão.',
            ],
            studyTip: 'Prefira frases médias e diretas a períodos longos difíceis de ler.',
          },
        ],
      },
    ],
  },
  {
    id: 'informatica',
    name: 'Informática',
    group: 'base',
    tagline: 'Sistemas operacionais, internet, navegadores, planilhas e segurança.',
    chapters: [
      {
        id: 'inf-essencial',
        title: 'Uso Diário e Produtividade',
        topics: [
          {
            id: 'inf-t1',
            title: 'Planilhas e Fórmulas Essenciais',
            level: 'Iniciante',
            readTime: '7 min',
            summary: 'Entenda referências relativas/absolutas e funções clássicas como SOMA, MÉDIA e SE.',
            keyPoints: [
              'Use $ (ex.: $A$1) para travar linha ou coluna ao copiar fórmulas.',
              'SE(teste; se_verdadeiro; se_falso) automatiza decisões lógicas.',
              'PROCV / PROCX buscam valores em tabelas relacionadas.',
            ],
            studyTip: 'Preste atenção em ponto e vírgula (;) vs. dois pontos (:) nos intervalos.',
          },
          {
            id: 'inf-t2',
            title: 'Internet, Navegadores e Segurança Digital',
            level: 'Intermediário',
            readTime: '8 min',
            summary: 'Diferenças entre phishing, malware, ransomware, cookies e autenticação em 2 fatores.',
            keyPoints: [
              'Phishing usa engenharia social para enganar o usuário e capturar dados.',
              'Ransomware criptografa arquivos e exige resgate; backup offline protege.',
              'Navegação anônima não esconde tráfego do provedor ou da rede local.',
            ],
            studyTip: 'Associe cada ameaça ao seu mecanismo principal de ataque.',
          },
        ],
      },
    ],
  },
  {
    id: 'ciencias-humanas',
    name: 'História, Geografia e Atualidades',
    group: 'base',
    tagline: 'Contexto do Brasil e do mundo, geopolítica e temas contemporâneos.',
    chapters: [
      {
        id: 'hum-brasil',
        title: 'Brasil Contemporâneo',
        topics: [
          {
            id: 'hum-t1',
            title: 'Constituições e República no Brasil',
            level: 'Intermediário',
            readTime: '8 min',
            summary: 'Linha do tempo essencial das fases republicanas e avanços sociais até 1988.',
            keyPoints: [
              '1891 inaugura a República federativa; 1934 amplia direitos trabalhistas.',
              '1988 consolida direitos fundamentais, voto direto e Estado Democrático.',
              'Relacione cada contexto econômico às mudanças institucionais.',
            ],
            studyTip: 'Monte uma linha do tempo de uma página com datas-chave.',
          },
          {
            id: 'hum-t2',
            title: 'Geopolítica, Meio Ambiente e Economia Global',
            level: 'Avançado',
            readTime: '9 min',
            summary: 'Blocos econômicos, transição energética, matrizes produtivas e urbanização.',
            keyPoints: [
              'Diferencie zonas de livre comércio, união aduaneira e mercado comum.',
              'Acompanhe temas de energia limpa, clima e cadeias globais de suprimentos.',
              'No Brasil, observe logística de transportes e agronegócio.',
            ],
            studyTip: 'Conecte notícias atuais a conceitos clássicos de geografia.',
          },
        ],
      },
    ],
  },
  {
    id: 'ciencias-natureza',
    name: 'Física, Química e Biologia',
    group: 'base',
    tagline: 'Conceitos essenciais de ciências da natureza do ensino médio.',
    chapters: [
      {
        id: 'nat-base',
        title: 'Conceitos Fundamentais',
        topics: [
          {
            id: 'nat-t1',
            title: 'Cinemática, Leis de Newton e Energia (Física)',
            level: 'Intermediário',
            readTime: '9 min',
            summary: 'Velocidade média, aceleração, força resultante e conservação de energia.',
            keyPoints: [
              '1ª Lei (Inércia): corpos tendem a manter seu estado de movimento.',
              '2ª Lei: força resultante = massa × aceleração.',
              'Converta sempre km/h para m/s dividindo por 3,6.',
            ],
            studyTip: 'Escreva os dados e as unidades antes de escolher a fórmula.',
          },
          {
            id: 'nat-t2',
            title: 'Ecologia, Células e Genética Básica (Biologia)',
            level: 'Iniciante',
            readTime: '8 min',
            summary: 'Cadeias alimentares, estrutura celular e princípios da hereditariedade.',
            keyPoints: [
              'Produtores geram energia; consumidores e decompositores reciclam matéria.',
              'Células eucariontes têm núcleo delimitado; procariontes não.',
              'DNA armazena a informação genética; RNA participa da síntese de proteínas.',
            ],
            studyTip: 'Use diagramas curtos para fixar fluxos de energia e ciclos biológicos.',
          },
          {
            id: 'nat-t3',
            title: 'Ligações Químicas, pH e Estequiometria (Química)',
            level: 'Avançado',
            readTime: '10 min',
            summary: 'Diferença entre ligações iônicas/covalentes, escala de acidez e balanceamento.',
            keyPoints: [
              'pH < 7 é ácido, pH = 7 é neutro, pH > 7 é básico.',
              'Ligação iônica transfere elétrons; covalente compartilha.',
              'Em reações químicas, sempre balanceie a equação antes de calcular massas.',
            ],
            studyTip: 'Pratique proporções simples para resolver estequiometria com calma.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // MATÉRIAS AVANÇADAS & ESPECÍFICAS POR ÁREA
  // =========================================================================
  {
    id: 'dir-constitucional',
    name: 'Direito Constitucional',
    group: 'especifica',
    area: 'direito',
    tagline: 'Direitos fundamentais, organização do Estado e controle de constitucionalidade.',
    chapters: [
      {
        id: 'dc-cap1',
        title: 'Constituição e Direitos',
        topics: [
          {
            id: 'dc-t1',
            title: 'Direitos e Garantias Fundamentais (Art. 5º)',
            level: 'Iniciante',
            readTime: '9 min',
            summary: 'Inviolabilidade de domicílio, sigilo de comunicações, devido processo e remédios.',
            keyPoints: [
              'Casa é asilo inviolável: exceções em flagrante, desastre, socorro ou ordem judicial de dia.',
              'Habeas corpus protege locomoção; mandado de segurança protege direito líquido e certo.',
              'Direitos fundamentais têm aplicação imediata, mas não são absolutos.',
            ],
            studyTip: 'Compare os remédios constitucionais em uma tabela de 1 coluna por remédio.',
          },
          {
            id: 'dc-t2',
            title: 'Controle de Constitucionalidade',
            level: 'Avançado',
            readTime: '12 min',
            summary: 'Diferenças entre controle difuso e concentrado (ADI, ADC, ADPF).',
            keyPoints: [
              'Difuso: qualquer juiz no caso concreto; efeito em regra entre as partes.',
              'Concentrado: julgado pelo STF com eficácia geral e efeito vinculante.',
              'Modulação de efeitos exige maioria de dois terços no STF.',
            ],
            studyTip: 'Foque nos legitimados universais vs. especiais que precisam de pertinência temática.',
          },
        ],
      },
    ],
  },
  {
    id: 'dir-administrativo',
    name: 'Direito Administrativo',
    group: 'especifica',
    area: 'direito',
    tagline: 'Princípios, atos administrativos, licitações e responsabilidade civil.',
    chapters: [
      {
        id: 'da-cap1',
        title: 'Regime Jurídico e Atos',
        topics: [
          {
            id: 'da-t1',
            title: 'Princípios (LIMPE) e Poderes Administrativos',
            level: 'Iniciante',
            readTime: '7 min',
            summary: 'Base de atuação da administração pública e limites do poder de polícia.',
            keyPoints: [
              'Legalidade, Impessoalidade, Moralidade, Publicidade e Eficiência.',
              'Poder vinculado não dá margem de escolha; discricionário permite conveniência e oportunidade.',
              'Autoexecutoriedade nem sempre está presente em todos os atos.',
            ],
            studyTip: 'Leia cada caso concreto perguntando: a lei deixou margem ou impôs regra?',
          },
          {
            id: 'da-t2',
            title: 'Anulação, Revogação e Convalidação',
            level: 'Intermediário',
            readTime: '8 min',
            summary: 'Quando um ato viciado deve ser anulado e quando um ato válido é revogado.',
            keyPoints: [
              'Anulação: vício de legalidade (efeito retroativo ex tunc).',
              'Revogação: motivo de conveniência/oportunidade (efeito ex nunc).',
              'Convalidação corrige defeitos sanáveis (competência não exclusiva e forma não essencial).',
            ],
            studyTip: 'Associe: Anular = Legalidade; Revogar = Mérito.',
          },
        ],
      },
    ],
  },
  {
    id: 'pol-penal',
    name: 'Direito Penal e Processo Penal',
    group: 'especifica',
    area: 'policial',
    tagline: 'Teoria do crime, inquérito policial, prisões e provas.',
    chapters: [
      {
        id: 'pp-cap1',
        title: 'Teoria do Crime e Investigação',
        topics: [
          {
            id: 'pp-t1',
            title: 'Fato Típico, Ilicitude e Culpabilidade',
            level: 'Intermediário',
            readTime: '9 min',
            summary: 'Estrutura analítica do crime adotada pela maioria da doutrina.',
            keyPoints: [
              'Fato típico exige conduta, resultado (quando aplicável), nexo causal e tipicidade.',
              'Excludentes de ilicitude: legítima defesa, estado de necessidade, estrito cumprimento e exercício regular.',
              'Culpabilidade reúne imputabilidade, potencial consciência e exigibilidade de conduta diversa.',
            ],
            studyTip: 'Resolva questões perguntando qual degrau foi eliminado pelo enunciado.',
          },
          {
            id: 'pp-t2',
            title: 'Inquérito Policial e Flagrante Delito',
            level: 'Iniciante',
            readTime: '8 min',
            summary: 'Características do inquérito policial e hipóteses de prisão em flagrante.',
            keyPoints: [
              'O inquérito é escrito, sigiloso, dispensável e inquisitivo.',
              'Flagrante próprio, impróprio (perseguição logo após) e presumido (encontro com objetos).',
              'O juiz deve analisar conversão em preventiva ou liberdade em audiência de custódia.',
            ],
            studyTip: 'Memorize os prazos de conclusão do inquérito (réu preso vs. solto).',
          },
        ],
      },
    ],
  },
  {
    id: 'pol-transito',
    name: 'Legislação de Trânsito (CTB)',
    group: 'especifica',
    area: 'policial',
    tagline: 'Normas de circulação, infrações, penalidades e crimes de trânsito.',
    chapters: [
      {
        id: 'ctb-cap1',
        title: 'Circulação e Infrações',
        topics: [
          {
            id: 'ctb-t1',
            title: 'Preferência, Velocidades e Sinalização',
            level: 'Iniciante',
            readTime: '7 min',
            summary: 'Regras de ouro de velocidade máxima e prioridade em vias sem sinalização.',
            keyPoints: [
              'Sem sinalização: preferência para quem vem pela direita (ou rotatória).',
              'Vias urbanas: trânsito rápido (80), arterial (60), coletora (40), local (30).',
              'A sinalização vertical e as ordens do agente prevalecem sobre regras gerais.',
            ],
            studyTip: 'Releia sempre a hierarquia da sinalização antes das provas.',
          },
        ],
      },
    ],
  },
  {
    id: 'ti-redes-sec',
    name: 'Redes e Segurança da Informação',
    group: 'especifica',
    area: 'ti',
    tagline: 'TCP/IP, DNS, HTTP, criptografia, IAM e arquitetura defensiva.',
    chapters: [
      {
        id: 'ti-cap1',
        title: 'Fundamentos de Redes e Defesa',
        topics: [
          {
            id: 'ti-t1',
            title: 'Modelo TCP/IP, Portas e Protocolos',
            level: 'Iniciante',
            readTime: '8 min',
            summary: 'Como dados trafegam da aplicação até o enlace físico e as principais portas.',
            keyPoints: [
              'TCP garante entrega ordenada; UDP prioriza baixa latência.',
              'Portas comuns: HTTP (80), HTTPS (443), SSH (22), DNS (53).',
              'NAT traduz endereços privados internos para endereços públicos.',
            ],
            studyTip: 'Desenhe o caminho de uma requisição HTTPS do navegador ao servidor.',
          },
          {
            id: 'ti-t2',
            title: 'Criptografia, Assinatura Digital e Zero Trust',
            level: 'Avançado',
            readTime: '10 min',
            summary: 'Diferenças entre hash, simétrica/assimétrica e controle de acesso por menor privilégio.',
            keyPoints: [
              'Hash é unidirecional e garante integridade; não serve para recuperar o texto.',
              'Assimetria (par pública/privada) viabiliza troca de chaves e assinatura digital.',
              'Zero Trust verifica continuamente identidade, contexto e permissão.',
            ],
            studyTip: 'Associe cada pilar: Confidencialidade, Integridade, Disponibilidade e Autenticidade.',
          },
        ],
      },
    ],
  },
  {
    id: 'ti-sql-cloud',
    name: 'Banco de Dados, SQL e Cloud',
    group: 'especifica',
    area: 'ti',
    tagline: 'Modelagem relacional, índices, transações ACID e serviços em nuvem.',
    chapters: [
      {
        id: 'ti-cap2',
        title: 'Dados e Arquitetura',
        topics: [
          {
            id: 'ti-t3',
            title: 'Normalização, Índices e Transações ACID',
            level: 'Intermediário',
            readTime: '9 min',
            summary: 'Estruture tabelas sem redundância e garanta consistência sob concorrência.',
            keyPoints: [
              '1FN, 2FN e 3FN eliminam atributos repetidos e dependências parciais/transitivas.',
              'Índices aceleram leitura (SELECT), mas exigem custo extra em escrita (INSERT/UPDATE).',
              'ACID: Atomicidade, Consistência, Isolamento e Durabilidade.',
            ],
            studyTip: 'Revise planos de execução e tipos de JOIN com exemplos práticos.',
          },
          {
            id: 'ti-t4',
            title: 'Computação em Nuvem e Escalabilidade',
            level: 'Avançado',
            readTime: '8 min',
            summary: 'IaaS, PaaS, SaaS, alta disponibilidade multi-zona e balanceamento de carga.',
            keyPoints: [
              'Escalabilidade vertical aumenta a máquina; horizontal soma mais instâncias.',
              'Alta disponibilidade reduz tempo de parada com redundância automática.',
              'Modelo de responsabilidade compartilhada separa segurança da nuvem e na nuvem.',
            ],
            studyTip: 'Compare custos sob demanda vs. reservados em cenários de carga constante.',
          },
        ],
      },
    ],
  },
];

export function getBookSubjectsForArea(area: StudyArea): StudyBookSubject[] {
  return STUDY_BOOK_SUBJECTS.filter(
    (subject) => subject.group === 'base' || subject.area === area
  );
}

export function countSubjectTopics(subject: StudyBookSubject): number {
  return subject.chapters.reduce((sum, ch) => sum + ch.topics.length, 0);
}
