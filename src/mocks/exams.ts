import type { MockExam, StudyArea } from '../types/mvp.ts';

export const MOCK_EXAMS: MockExam[] = [
  // =========================================================================
  // MINI-TESTES DIAGNÓSTICOS (1 por área — usados em /diagnostico)
  // =========================================================================
  {
    id: 'diagnostico-direito',
    title: 'Mini-Teste Diagnóstico — Direito & Tribunais',
    subtitle: 'Calibração inicial de Direito Constitucional, Administrativo e Processo Civil.',
    area: 'direito',
    board: 'FGV',
    durationMinutes: 20,
    category: 'diagnostico',
    isDiagnostic: true,
    questions: [
      {
        id: 'dd-1',
        subject: 'Direito Constitucional',
        topic: 'Controle de Constitucionalidade',
        board: 'FGV',
        difficulty: 'Média',
        statement:
          'Sobre o controle concentrado de constitucionalidade no ordenamento brasileiro, assinale a alternativa correta quanto aos efeitos da decisão definitiva de mérito proferida pelo STF em ADI.',
        options: [
          { id: 'A', text: 'Produz efeitos apenas inter partes, exigindo resolução do Senado para alcançar terceiros.' },
          { id: 'B', text: 'Produz eficácia contra todos (erga omnes) e efeito vinculante em relação aos demais órgãos do Poder Judiciário e à Administração Pública.' },
          { id: 'C', text: 'Vincula o Poder Legislativo, impedindo a edição de nova lei com conteúdo idêntico sob qualquer hipótese.' },
          { id: 'D', text: 'Admite modulação de efeitos apenas por maioria simples dos Ministros presentes na sessão.' },
          { id: 'E', text: 'Não alcança leis estaduais, cujo controle concentrado é exclusivo do Tribunal de Justiça local.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Confusão entre controle difuso (inter partes) e concentrado (erga omnes + vinculante sem atingir o Legislativo na função típica).',
        correctionAction:
          'Revise o art. 102, § 2º, da CF/88 e memorize a tríade: erga omnes + vinculante ao Judiciário e à Administração + não vincula o Legislativo nem o próprio STF.',
        recommendedMaterialTitle: 'Mapa Mental: Efeitos das Decisões em ADI, ADC e ADPF',
      },
      {
        id: 'dd-2',
        subject: 'Direito Administrativo',
        topic: 'Atos Administrativos — Revogação e Anulação',
        board: 'FGV',
        difficulty: 'Fácil',
        statement:
          'Determinado órgão público constatou que um ato administrativo discricionário, embora perfeitamente legal, tornou-se inconveniente diante de nova diretriz orçamentária. Nesse caso, a Administração deverá:',
        options: [
          { id: 'A', text: 'Anular o ato com efeitos ex tunc, desconstituindo todos os direitos adquiridos.' },
          { id: 'B', text: 'Revogar o ato por razões de conveniência e oportunidade, com efeitos ex nunc, respeitados os direitos adquiridos.' },
          { id: 'C', text: 'Convalidar o ato mediante ratificação pelo Poder Judiciário.' },
          { id: 'D', text: 'Declarar a caducidade automática sem necessidade de motivação.' },
          { id: 'E', text: 'Aguardar provocação judicial, pois apenas o Judiciário pode revogar atos discricionários.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Troca clássica entre revogação (mérito, ex nunc, privativa da Administração) e anulação (ilegalidade, ex tunc).',
        correctionAction:
          'Monte uma tabela comparativa de 4 linhas: Motivo, Efeito temporal, Quem pode praticar e Limite (Súmula 473/STF).',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Extinção dos Atos Administrativos e Súmula 473',
      },
      {
        id: 'dd-3',
        subject: 'Direito Processual Civil',
        topic: 'Tutelas Provisórias',
        board: 'FGV',
        difficulty: 'Média',
        statement:
          'No regime do CPC/2015, a tutela provisória de evidência diferencia-se da tutela de urgência porque:',
        options: [
          { id: 'A', text: 'Exige demonstração cumulativa de perigo de dano e risco ao resultado útil do processo.' },
          { id: 'B', text: 'Dispensa a demonstração de perigo de dano ou de risco ao resultado útil do processo.' },
          { id: 'C', text: 'Só pode ser concedida após o trânsito em julgado da sentença de mérito.' },
          { id: 'D', text: 'Exige obrigatoriamente caução real ou fidejussória prévia pelo requerente.' },
          { id: 'E', text: 'Não pode ser concedida liminarmente em nenhuma das hipóteses do art. 311 do CPC.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Associação equivocada de periculum in mora a todas as tutelas provisórias.',
        correctionAction:
          'Leia o art. 311 do CPC destacando quais incisos permitem concessão liminar (incisos II e III) e fixe que a tutela de evidência dispensa urgência.',
        recommendedMaterialTitle: 'Lei Esquematizada: Tutelas Provisórias no CPC (Arts. 294 a 311)',
      },
      {
        id: 'dd-4',
        subject: 'Direito Administrativo',
        topic: 'Nova Lei de Licitações (Lei 14.133/2021)',
        board: 'FGV',
        difficulty: 'Difícil',
        statement:
          'Segundo a Lei nº 14.133/2021, qual modalidade de licitação destina-se à contratação de obras, serviços e compras em que a Administração realiza diálogos com licitantes previamente selecionados para desenvolver alternativas capazes de atender às suas necessidades?',
        options: [
          { id: 'A', text: 'Tomada de preços técnica' },
          { id: 'B', text: 'Convite qualificado' },
          { id: 'C', text: 'Diálogo competitivo' },
          { id: 'D', text: 'Concurso de projetos' },
          { id: 'E', text: 'Pregão eletrônico estruturado' },
        ],
        correctOptionId: 'C',
        errorReasonHint: 'Confusão com modalidades extintas da Lei 8.666/93 (tomada de preços e convite).',
        correctionAction:
          'Fixe as 5 modalidades vigentes da Lei 14.133/2021 (Pregão, Concorrência, Concurso, Leilão e Diálogo Competitivo) e revise o art. 32.',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Modalidades na Lei 14.133/2021',
      },
    ],
  },
  {
    id: 'diagnostico-policial',
    title: 'Mini-Teste Diagnóstico — Carreiras Policiais',
    subtitle: 'Calibração inicial de Direito Penal, Processual Penal e Legislação Extravagante.',
    area: 'policial',
    board: 'CEBRASPE',
    durationMinutes: 20,
    category: 'diagnostico',
    isDiagnostic: true,
    questions: [
      {
        id: 'dp-1',
        subject: 'Direito Processual Penal',
        topic: 'Inquérito Policial',
        board: 'CEBRASPE',
        difficulty: 'Fácil',
        statement:
          'Acerca das características do inquérito policial no Código de Processo Penal, assinale a opção correta.',
        options: [
          { id: 'A', text: 'A autoridade policial pode mandar arquivar os autos do inquérito quando convencida da atipicidade do fato.' },
          { id: 'B', text: 'O inquérito policial é procedimento administrativo inquisitivo, dispensável para o oferecimento da denúncia quando houver justa causa por outros meios.' },
          { id: 'C', text: 'O sigilo do inquérito impede o acesso do advogado do investigado aos elementos de prova já documentados nos autos.' },
          { id: 'D', text: 'É obrigatório o contraditório pleno e a ampla defesa em todas as diligências investigativas em andamento.' },
          { id: 'E', text: 'A instauração de inquérito em crimes de ação penal pública incondicionada depende de representação da vítima.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Pegadinha recorrente sobre arquivamento pela autoridade policial (vedado pelo art. 17 CPP) e Súmula Vinculante 14.',
        correctionAction:
          'Revise os arts. 17 e 20 do CPP junto à Súmula Vinculante 14 do STF (acesso do defensor apenas ao já documentado).',
        recommendedMaterialTitle: 'Mapa Mental: Características do Inquérito Policial e SV 14',
      },
      {
        id: 'dp-2',
        subject: 'Direito Penal',
        topic: 'Teoria do Crime — Excludentes de Ilicitude',
        board: 'CEBRASPE',
        difficulty: 'Média',
        statement:
          'No que tange à legítima defesa no Código Penal brasileiro, assinale a alternativa correta.',
        options: [
          { id: 'A', text: 'Admite-se legítima defesa real contra agressão futura e meramente hipotética.' },
          { id: 'B', text: 'O agente que atua em legítima defesa nunca responde por excesso, ainda que doloso.' },
          { id: 'C', text: 'Entende-se em legítima defesa quem, usando moderadamente dos meios necessários, repele injusta agressão, atual ou iminente, a direito seu ou de outrem.' },
          { id: 'D', text: 'A legítima defesa exige que o agente tenha o dever legal de fugir antes de reagir (commodus discessus obrigatório).' },
          { id: 'E', text: 'Não se aplica a agentes de segurança pública para repelir agressão a refém.' },
        ],
        correctOptionId: 'C',
        errorReasonHint: 'Dúvida sobre o alcance do excesso punível (doloso ou culposo) e do parágrafo único do art. 25 do CP.',
        correctionAction:
          'Releia o art. 23 e o art. 25 do Código Penal, destacando a diferença entre agressão atual/iminente e agressão passada (vingança).',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Excludentes de Ilicitude e Pacote Anticrime',
      },
      {
        id: 'dp-3',
        subject: 'Legislação Penal Extravagante',
        topic: 'Lei de Drogas (Lei 11.343/2006)',
        board: 'CEBRASPE',
        difficulty: 'Média',
        statement:
          'Sobre o chamado tráfico privilegiado previsto no art. 33, § 4º, da Lei nº 11.343/2006, assinale a opção correta conforme entendimento consolidado dos Tribunais Superiores.',
        options: [
          { id: 'A', text: 'Possui natureza hedionda, impedindo a substituição por pena restritiva de direitos.' },
          { id: 'B', text: 'Exige primariedade, bons antecedentes, não dedicação a atividades criminosas e não integração a organização criminosa, afastando a hediondez.' },
          { id: 'C', text: 'Aplica-se mesmo quando o réu integra organização criminosa, desde que seja primário.' },
          { id: 'D', text: 'Reduz a pena em exatamente 1/6, sem margem de variação para o magistrado.' },
          { id: 'E', text: 'Só pode ser reconhecido em casos de porte para consumo pessoal.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Desatualização sobre o afastamento da hediondez do tráfico privilegiado (art. 112, § 5º, LEP e jurisprudência STF/STJ).',
        correctionAction:
          'Revise os 4 requisitos cumulativos do art. 33, § 4º, da Lei 11.343/06 e anote: tráfico privilegiado NÃO é equiparado a hediondo.',
        recommendedMaterialTitle: 'Caderno de Jurisprudência: Lei de Drogas para Carreiras Policiais',
      },
      {
        id: 'dp-4',
        subject: 'Direito Constitucional',
        topic: 'Segurança Pública (Art. 144 da CF/88)',
        board: 'CEBRASPE',
        difficulty: 'Difícil',
        statement:
          'Nos termos do art. 144 da Constituição Federal, a apuração de infrações penais contra a ordem política e social ou em detrimento de bens, serviços e interesses da União compete:',
        options: [
          { id: 'A', text: 'À Polícia Rodoviária Federal, com exclusividade.' },
          { id: 'B', text: 'À Polícia Federal, exercendo com exclusividade as funções de polícia judiciária da União.' },
          { id: 'C', text: 'À Polícia Civil dos Estados, por delegação constitucional originária.' },
          { id: 'D', text: 'À Polícia Penal Federal, em regime concorrente.' },
          { id: 'E', text: 'À Polícia Militar do Distrito Federal.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Troca entre polícia ostensiva/patrulhamento (PRF/PM) e polícia judiciária da União (PF).',
        correctionAction:
          'Faça a matriz do art. 144 separando competências de PF, PRF, PFF, PC, PM, CBM e Polícias Penais.',
        recommendedMaterialTitle: 'Lei Esquematizada: Art. 144 da CF/88 Ponto a Ponto',
      },
    ],
  },
  {
    id: 'diagnostico-ti',
    title: 'Mini-Teste Diagnóstico — TI & Dados',
    subtitle: 'Calibração inicial de Engenharia de Software, Banco de Dados, Redes e Segurança.',
    area: 'ti',
    board: 'CEBRASPE',
    durationMinutes: 20,
    category: 'diagnostico',
    isDiagnostic: true,
    questions: [
      {
        id: 'dt-1',
        subject: 'Banco de Dados',
        topic: 'Propriedades ACID e Isolamento',
        board: 'CEBRASPE',
        difficulty: 'Fácil',
        statement:
          'Em sistemas gerenciadores de bancos de dados relacionais, qual propriedade ACID assegura que uma transação bem-sucedida tenha seus efeitos permanentemente gravados mesmo diante de falha de energia subsequente?',
        options: [
          { id: 'A', text: 'Atomicidade (Atomicity)' },
          { id: 'B', text: 'Consistência (Consistency)' },
          { id: 'C', text: 'Isolamento (Isolation)' },
          { id: 'D', text: 'Durabilidade (Durability)' },
          { id: 'E', text: 'Idempotência (Idempotency)' },
        ],
        correctOptionId: 'D',
        errorReasonHint: 'Confusão frequente entre Atomicidade (tudo ou nada) e Durabilidade (persistência após commit via WAL/redo log).',
        correctionAction:
          'Associe cada letra do ACID ao mecanismo físico no SGBD: A = Rollback/Undo, I = Locks/MVCC, D = Write-Ahead Log (WAL) em disco.',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Transações ACID, Níveis de Isolamento e MVCC',
      },
      {
        id: 'dt-2',
        subject: 'Segurança da Informação',
        topic: 'Criptografia Assimétrica e Assinatura Digital',
        board: 'CEBRASPE',
        difficulty: 'Média',
        statement:
          'Para garantir autenticidade, integridade e não repúdio de um documento eletrônico por meio de assinatura digital com criptografia assimétrica, o emissor deve:',
        options: [
          { id: 'A', text: 'Cifrar o hash do documento utilizando sua própria chave privada.' },
          { id: 'B', text: 'Cifrar o documento inteiro com a chave pública do emissor.' },
          { id: 'C', text: 'Aplicar apenas uma função hash MD5 sem uso de chaves.' },
          { id: 'D', text: 'Cifrar o hash utilizando a chave privada do destinatário.' },
          { id: 'E', text: 'Compartilhar sua chave privada com a Autoridade Certificadora para validação.' },
        ],
        correctOptionId: 'A',
        errorReasonHint: 'Inversão entre confidencialidade (cifra com chave pública do destinatário) e assinatura digital (cifra o hash com chave privada do emissor).',
        correctionAction:
          'Memorize a regra de ouro: Confidencialidade = Chave Pública do Destinatário; Assinatura Digital = Hash + Chave Privada do Remetente.',
        recommendedMaterialTitle: 'Mapa Mental: Criptografia Simétrica, Assimétrica e ICP-Brasil',
      },
      {
        id: 'dt-3',
        subject: 'Engenharia de Software',
        topic: 'Princípios SOLID e Arquitetura Limpa',
        board: 'FGV',
        difficulty: 'Média',
        statement:
          'O Princípio da Inversão de Dependência (DIP — letra D do SOLID) estabelece que:',
        options: [
          { id: 'A', text: 'Classes de alto nível devem instanciar diretamente implementações concretas de banco de dados.' },
          { id: 'B', text: 'Módulos de alto nível não devem depender de módulos de baixo nível; ambos devem depender de abstrações.' },
          { id: 'C', text: 'Interfaces devem concentrar o máximo de métodos possível para evitar múltiplos arquivos.' },
          { id: 'D', text: 'Subclasses nunca podem substituir suas superclasses em tempo de execução.' },
          { id: 'E', text: 'Todo componente de domínio deve depender diretamente do framework HTTP.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Confusão entre Inversão de Dependência (DIP) e Segregação de Interfaces (ISP).',
        correctionAction:
          'Reescreva um exemplo mental de DIP: `OrderService` (alto nível) depende da interface `PaymentGateway`, e `StripeAdapter` (baixo nível) implementa `PaymentGateway`.',
        recommendedMaterialTitle: 'Resumo Cirúrgico: SOLID, Clean Architecture e Padrões GoF em Provas',
      },
      {
        id: 'dt-4',
        subject: 'Redes & Cloud',
        topic: 'Protocolos HTTP/REST e Idempotência',
        board: 'CESGRANRIO',
        difficulty: 'Difícil',
        statement:
          'De acordo com a especificação semântica do HTTP (RFC 9110), qual conjunto contém apenas métodos considerados idempotentes?',
        options: [
          { id: 'A', text: 'GET, POST e PATCH' },
          { id: 'B', text: 'GET, PUT e DELETE' },
          { id: 'C', text: 'POST, PUT e CONNECT' },
          { id: 'D', text: 'PATCH, POST e DELETE' },
          { id: 'E', text: 'GET, POST e HEAD' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Esquecimento de que POST não é idempotente (múltiplas chamadas podem criar múltiplos recursos), enquanto PUT e DELETE são idempotentes.',
        correctionAction:
          'Revise a tabela RFC 9110 separando Métodos Seguros (GET, HEAD, OPTIONS) de Métodos Idempotentes (GET, HEAD, OPTIONS, PUT, DELETE).',
        recommendedMaterialTitle: 'Resumo Cirúrgico: HTTP, REST, JWT e OAuth 2.0 para Concursos',
      },
    ],
  },

  // =========================================================================
  // SIMULADOS REGULARES (usados em /prova/:id)
  // =========================================================================
  {
    id: 'simulado-direito-trf',
    title: 'Simulado Blindado TRF — Analista Judiciário',
    subtitle: 'Bateria focada em Constitucional, Administrativo e Processo Civil no padrão FGV.',
    area: 'direito',
    board: 'FGV',
    durationMinutes: 45,
    category: 'simulado',
    questions: [
      {
        id: 'sd-1',
        subject: 'Direito Constitucional',
        topic: 'Direitos Fundamentais e Remédios Constitucionais',
        board: 'FGV',
        difficulty: 'Média',
        statement:
          'A ausência de norma regulamentadora que torne inviável o exercício de liberdades constitucionais e das prerrogativas inerentes à nacionalidade, à soberania e à cidadania desafia a impetração de:',
        options: [
          { id: 'A', text: 'Habeas Data' },
          { id: 'B', text: 'Mandado de Injunção' },
          { id: 'C', text: 'Ação Popular' },
          { id: 'D', text: 'Mandado de Segurança preventivo' },
          { id: 'E', text: 'Reclamação Constitucional originária' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Troca entre Mandado de Injunção (omissão normativa inviabilizando direito) e Mandado de Segurança (direito líquido e certo).',
        correctionAction:
          'Revise o art. 5º, LXXI, da CF/88 e a Lei 13.300/2016 diferenciando efeitos concretistas individuais e coletivos.',
        recommendedMaterialTitle: 'Mapa Mental: Remédios Constitucionais (Art. 5º CF/88)',
      },
      {
        id: 'sd-2',
        subject: 'Direito Administrativo',
        topic: 'Responsabilidade Civil do Estado',
        board: 'FGV',
        difficulty: 'Média',
        statement:
          'À luz do art. 37, § 6º, da Constituição Federal e da jurisprudência do STF, a responsabilidade civil do Estado por danos causados por seus agentes nessa qualidade é, em regra:',
        options: [
          { id: 'A', text: 'Subjetiva, exigindo comprovação de dolo ou culpa grave do servidor.' },
          { id: 'B', text: 'Objetiva, sob a modalidade do risco integral, sem admissão de excludentes.' },
          { id: 'C', text: 'Objetiva, sob a teoria do risco administrativo, admitindo excludentes como culpa exclusiva da vítima e caso fortuito externo.' },
          { id: 'D', text: 'Subsidiária, exigindo execução prévia do patrimônio pessoal do agente público.' },
          { id: 'E', text: 'Inaplicável às pessoas jurídicas de direito privado prestadoras de serviço público.' },
        ],
        correctOptionId: 'C',
        errorReasonHint: 'Confusão entre Risco Administrativo (regra geral, admite excludentes) e Risco Integral (exceções como dano nuclear).',
        correctionAction:
          'Anote o Tema 940 do STF (dupla garantia: ação direta contra o Estado, regresso contra o agente se dolo/culpa) e as excludentes do risco administrativo.',
        recommendedMaterialTitle: 'Caderno de Jurisprudência: Responsabilidade Civil do Estado no STF',
      },
      {
        id: 'sd-3',
        subject: 'Direito Processual Civil',
        topic: 'Sistema de Precedentes (Art. 927 CPC)',
        board: 'FGV',
        difficulty: 'Difícil',
        statement:
          'No sistema de precedentes do CPC/2015, a técnica pela qual o juiz demonstra que o caso concreto em julgamento apresenta particularidades fáticas relevantes que afastam a aplicação da ratio decidendi de um precedente vinculante denomina-se:',
        options: [
          { id: 'A', text: 'Overruling' },
          { id: 'B', text: 'Distinguishing' },
          { id: 'C', text: 'Overriding' },
          { id: 'D', text: 'Prospective overruling' },
          { id: 'E', text: 'Reclamação de uniformização' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Mistura entre superação do precedente (overruling) e distinção do caso concreto (distinguishing).',
        correctionAction:
          'Fixe o glossário de precedentes: Distinguishing = afastar por diferença fática; Overruling = superar totalmente o precedente; Overriding = superação parcial.',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Precedentes Obrigatórios no CPC/2015',
      },
    ],
  },
  {
    id: 'simulado-policial-pf',
    title: 'Simulado Blindado PF — Agente de Polícia Federal',
    subtitle: 'Questões inéditas no estilo CEBRASPE focadas em Penal, Processo Penal e Legislação Especial.',
    area: 'policial',
    board: 'CEBRASPE',
    durationMinutes: 45,
    category: 'simulado',
    questions: [
      {
        id: 'sp-1',
        subject: 'Direito Processual Penal',
        topic: 'Prisão em Flagrante e Audiência de Custódia',
        board: 'CEBRASPE',
        difficulty: 'Média',
        statement:
          'Após receber o auto de prisão em flagrante, no prazo máximo de até 24 horas após a realização da prisão, o juiz deverá promover audiência de custódia com a presença do acusado, seu advogado ou defensor público e membro do Ministério Público. Sobre essa etapa, é correto afirmar que:',
        options: [
          { id: 'A', text: 'A ausência de audiência de custódia nunca gera ilegalidade da prisão, segundo o CPP.' },
          { id: 'B', text: 'O magistrado pode relaxar a prisão ilegal, convertê-la em preventiva quando presentes os requisitos do art. 312, ou conceder liberdade provisória.' },
          { id: 'C', text: 'O juiz pode converter de ofício a prisão em flagrante em preventiva sem requerimento do MP ou representação da autoridade policial.' },
          { id: 'D', text: 'A audiência de custódia destina-se ao julgamento definitivo do mérito da ação penal.' },
          { id: 'E', text: 'É dispensada a presença de advogado quando o preso confessa na delegacia.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Pegadinha pós-Pacote Anticrime: o juiz NÃO pode decretar ou converter preventiva de ofício (art. 311 CPP).',
        correctionAction:
          'Revise os arts. 310 e 311 do CPP após a Lei 13.964/2019: vedação absoluta de prisão preventiva de ofício pelo juiz.',
        recommendedMaterialTitle: 'Lei Esquematizada: Prisões e Medidas Cautelares no CPP',
      },
      {
        id: 'sp-2',
        subject: 'Legislação Extravagante',
        topic: 'Lei de Abuso de Autoridade (Lei 13.869/2019)',
        board: 'CEBRASPE',
        difficulty: 'Média',
        statement:
          'Para a configuração dos crimes previstos na Lei nº 13.869/2019 (Abuso de Autoridade), exige-se:',
        options: [
          { id: 'A', text: 'Apenas culpa consciente, bastando divergência na interpretação da lei.' },
          { id: 'B', text: 'Dolo específico (finalidade de prejudicar outrem, beneficiar a si ou a terceiro, ou agir por mero capricho ou satisfação pessoal).' },
          { id: 'C', text: 'Responsabilidade penal objetiva sempre que o ato administrativo for anulado.' },
          { id: 'D', text: 'Condenação prévia na esfera administrativa disciplinar.' },
          { id: 'E', text: 'Que o agente seja exclusivamente servidor estatutário estável.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Esquecimento do elemento subjetivo especial do tipo previsto no art. 1º, § 1º, da Lei 13.869/2019.',
        correctionAction:
          'Releia o art. 1º, §§ 1º e 2º, da Lei 13.869/2019: não existe abuso de autoridade culposo e divergência hermenêutica não configura crime.',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Lei de Abuso de Autoridade para Delegado e Agente',
      },
      {
        id: 'sp-3',
        subject: 'Direito Penal',
        topic: 'Crimes contra a Administração Pública',
        board: 'CEBRASPE',
        difficulty: 'Difícil',
        statement:
          'O servidor público que exige, para si ou para outrem, direta ou indiretamente, ainda que fora da função ou antes de assumi-la, mas em razão dela, vantagem indevida pratica o crime de:',
        options: [
          { id: 'A', text: 'Corrupção passiva' },
          { id: 'B', text: 'Peculato-desvio' },
          { id: 'C', text: 'Concussão' },
          { id: 'D', text: 'Prevaricação' },
          { id: 'E', text: 'Excesso de exação privilegiado' },
        ],
        correctOptionId: 'C',
        errorReasonHint: 'Troca de núcleo verbal clássico: EXIGIR = Concussão (art. 316); SOLICITAR/RECEBER/ACEITAR PROMESSA = Corrupção Passiva (art. 317).',
        correctionAction:
          'Crie flashcards contrastando apenas os verbos nucleares dos arts. 312 a 319 do Código Penal.',
        recommendedMaterialTitle: 'Mapa Mental: Verbos Nucleares dos Crimes Funcionais (CP)',
      },
    ],
  },
  {
    id: 'simulado-ti-serpro',
    title: 'Simulado Blindado TI — Arquitetura, Dados & Segurança',
    subtitle: 'Bateria técnica sênior para Analista de TI e Perito Digital.',
    area: 'ti',
    board: 'CEBRASPE',
    durationMinutes: 45,
    category: 'simulado',
    questions: [
      {
        id: 'st-1',
        subject: 'Banco de Dados',
        topic: 'Indexação B-Tree vs Hash e Otimização SQL',
        board: 'CEBRASPE',
        difficulty: 'Média',
        statement:
          'Em bancos relacionais como PostgreSQL, por que índices B-Tree são preferidos em relação a índices Hash para consultas com operadores BETWEEN, > ou ORDER BY?',
        options: [
          { id: 'A', text: 'Porque índices Hash não suportam igualdade (=).' },
          { id: 'B', text: 'Porque índices B-Tree mantêm as chaves ordenadas, permitindo buscas por intervalo (range scans) e ordenação eficiente.' },
          { id: 'C', text: 'Porque índices B-Tree não ocupam espaço em disco.' },
          { id: 'D', text: 'Porque índices Hash exigem que a tabela esteja na 5ª Forma Normal.' },
          { id: 'E', text: 'Porque B-Tree elimina a necessidade de transações ACID.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Confusão sobre a limitação estrutural de funções hash (não preservam ordem relativa das chaves).',
        correctionAction:
          'Revise a comparação entre B-Tree (igualdade + intervalo + ordenação), Hash (igualdade O(1)), GIN (JSONB/full-text) e BRIN (séries temporais).',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Estruturas de Índices e Planos de Execução SQL',
      },
      {
        id: 'st-2',
        subject: 'Segurança da Informação',
        topic: 'OWASP Top 10 — Controle de Acesso Quebrado',
        board: 'FGV',
        difficulty: 'Média',
        statement:
          'Um aluno autenticado altera o parâmetro `/api/provas/resultado/402` para `/api/provas/resultado/403` e consegue ler o relatório de outro candidato. Essa vulnerabilidade é classificada como:',
        options: [
          { id: 'A', text: 'Cross-Site Scripting (XSS) refletido' },
          { id: 'B', text: 'Broken Access Control / IDOR (Insecure Direct Object Reference)' },
          { id: 'C', text: 'DNS Spoofing' },
          { id: 'D', text: 'Buffer Overflow de pilha' },
          { id: 'E', text: 'SQL Injection de segunda ordem' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Confundir falha de autorização no objeto (IDOR / Broken Access Control) com falha de sanitização de entrada (XSS/SQLi).',
        correctionAction:
          'Revise o OWASP A01:2021 (Broken Access Control) e anote a defesa obrigatória: checagem de ownership no backend e políticas RLS no banco.',
        recommendedMaterialTitle: 'Mapa Mental: OWASP Top 10 e Defesa em Profundidade',
      },
      {
        id: 'st-3',
        subject: 'Governança & Arquitetura',
        topic: 'Microsserviços — Padrão Circuit Breaker',
        board: 'CESGRANRIO',
        difficulty: 'Difícil',
        statement:
          'Em uma arquitetura distribuída de microsserviços, qual é o objetivo principal do padrão Circuit Breaker?',
        options: [
          { id: 'A', text: 'Criptografar payloads JSON entre dois serviços.' },
          { id: 'B', text: 'Interromper temporariamente chamadas a um serviço degradado, evitando falhas em cascata e esgotamento de threads.' },
          { id: 'C', text: 'Substituir bancos relacionais por filas de mensageria.' },
          { id: 'D', text: 'Forçar retentativas infinitas até que o serviço remoto responda.' },
          { id: 'E', text: 'Balancear DNS geograficamente entre regiões cloud.' },
        ],
        correctOptionId: 'B',
        errorReasonHint: 'Confusão entre Retry (tentar novamente) e Circuit Breaker (abrir o circuito após limiar de falhas para falhar rápido e proteger o sistema).',
        correctionAction:
          'Desenhe os 3 estados do Circuit Breaker: Closed (normal) → Open (falha rápida) → Half-Open (sonda de recuperação).',
        recommendedMaterialTitle: 'Resumo Cirúrgico: Padrões de Resiliência em Sistemas Distribuídos',
      },
    ],
  },
];

export function getDiagnosticExamForArea(area: StudyArea): MockExam {
  return (
    MOCK_EXAMS.find((exam) => exam.area === area && exam.isDiagnostic) ??
    MOCK_EXAMS[0]
  );
}

export function getExamsForArea(area: StudyArea): MockExam[] {
  return MOCK_EXAMS.filter((exam) => exam.area === area);
}

export function getExamById(id: string): MockExam | undefined {
  return MOCK_EXAMS.find((exam) => exam.id === id);
}
