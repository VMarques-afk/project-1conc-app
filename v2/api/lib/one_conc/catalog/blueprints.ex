defmodule OneConc.Catalog.Blueprints do
  @moduledoc """
  Estrutura de cada área: disciplinas, pesos e tópicos usados pelo motor adaptativo.
  Os nomes são os mesmos que o aluno escolhe em "Suas matérias".
  """

  @subjects %{
    "direito" => [
      {"dir-constitucional", "Direito Constitucional", 18, ~r/constitucional/iu,
       [
         "Direitos e Garantias Fundamentais",
         "Organização do Estado e dos Poderes",
         "Controle de Constitucionalidade"
       ]},
      {"dir-administrativo", "Direito Administrativo", 18, ~r/administrativ|licita/iu,
       [
         "Atos e Poderes Administrativos",
         "Licitações e Contratos (Lei 14.133/2021)",
         "Agentes Públicos e Improbidade",
         "Responsabilidade Civil do Estado"
       ]},
      {"dir-processual-penal", "Direito Processual Penal", 10, ~r/process\w* penal/iu,
       [
         "Inquérito Policial e Provas",
         "Prisões e Liberdade Provisória",
         "Ação Penal e Competência"
       ]},
      {"dir-penal", "Direito Penal", 10, ~r/penal/iu,
       [
         "Teoria do Crime",
         "Crimes contra a Administração Pública",
         "Penas e Extinção da Punibilidade"
       ]},
      {"dir-civil-cpc", "Direito Civil e CPC", 16, ~r/civil|cpc/iu,
       [
         "Pessoas, Bens e Negócio Jurídico",
         "Obrigações e Contratos",
         "Tutelas Provisórias e Recursos"
       ]},
      {"dir-portugues", "Língua Portuguesa", 14, ~r/portugu|crase|reda[çc]/iu,
       [
         "Compreensão e Interpretação de Textos",
         "Sintaxe, Pontuação e Crase",
         "Reescrita de Frases"
       ]},
      {"dir-etica-oab", "Ética Profissional (OAB)", 6, ~r/[ée]tica|oab/iu,
       ["Estatuto da Advocacia", "Código de Ética e Disciplina"]},
      {"dir-tributario", "Direito Tributário", 8, ~r/tribut/iu,
       ["Limitações ao Poder de Tributar", "Crédito Tributário", "Impostos em Espécie"]}
    ],
    "policial" => [
      {"pol-ti", "Tecnologia da Informação e Redes", 22,
       ~r/tecnologia|inform[áa]tica|redes|dados|ciber|seguran[çc]a da info/iu,
       [
         "Redes de Computadores e Protocolos TCP/IP",
         "Segurança da Informação, Criptografia e Malwares",
         "Banco de Dados e Mineração de Dados",
         "Programação em Python e R"
       ]},
      {"pol-transito", "Legislação de Trânsito (CTB)", 8, ~r/tr[âa]nsito|ctb/iu,
       [
         "Infrações, Penalidades e Medidas Administrativas",
         "Crimes de Trânsito",
         "Normas Gerais de Circulação"
       ]},
      {"pol-penal", "Direito Penal e Processual Penal", 20, ~r/penal/iu,
       [
         "Inquérito Policial e Provas no Processo Penal",
         "Prisões (Flagrante, Preventiva e Temporária)",
         "Crimes contra a Administração Pública e Fé Pública",
         "Legislação Penal Especial"
       ]},
      {"pol-const-adm", "Direito Constitucional e Administrativo", 15,
       ~r/constitucional|administrativ/iu,
       [
         "Direitos e Garantias Fundamentais",
         "Segurança Pública e Atribuições Policiais",
         "Atos Administrativos e Poderes da Administração",
         "Agentes Públicos, Licitações e Improbidade"
       ]},
      {"pol-portugues", "Língua Portuguesa", 15, ~r/portugu|crase/iu,
       [
         "Compreensão e Interpretação de Textos",
         "Sintaxe, Pontuação e Crase",
         "Reescrita de Frases e Correspondência Oficial"
       ]},
      {"pol-rlm", "Raciocínio Lógico", 8, ~r/racioc[íi]nio|l[óo]gic|matem[áa]tica/iu,
       ["Lógica Proposicional", "Conjuntos, Contagem e Probabilidade"]},
      {"pol-contabilidade", "Contabilidade Geral", 6, ~r/contab/iu,
       ["Patrimônio e Escrituração", "Demonstrações Contábeis"]},
      {"pol-criminologia", "Criminologia e Direitos Humanos", 6,
       ~r/criminolog|direitos humanos/iu,
       ["Teorias Criminológicas e Prevenção", "Sistema Internacional de Direitos Humanos"]}
    ],
    "ti" => [
      {"ti-redes", "Redes e Protocolos TCP/IP", 16, ~r/redes|tcp|protocolo/iu,
       [
         "Modelo TCP/IP, Endereçamento e Roteamento",
         "Protocolos de Aplicação (HTTP, DNS, SMTP)",
         "Equipamentos e Segmentação de Rede"
       ]},
      {"ti-seguranca", "Segurança da Informação", 18, ~r/seguran[çc]a|cripto|malware|ciber/iu,
       [
         "Criptografia, Hash e Assinatura Digital",
         "Ameaças, Malwares e Ataques Web",
         "Gestão de Segurança (ISO 27001 e LGPD)"
       ]},
      {"ti-banco", "Banco de Dados e SQL", 16, ~r/banco de dados|sql/iu,
       [
         "Modelagem Relacional e Normalização",
         "SQL: Consultas, Junções e Agregações",
         "Transações, Índices e NoSQL"
       ]},
      {"ti-cloud", "Cloud Computing (AWS / Azure)", 10, ~r/cloud|nuvem|aws|azure/iu,
       [
         "Modelos de Serviço e Implantação",
         "Responsabilidade Compartilhada",
         "Containers e Orquestração"
       ]},
      {"ti-engenharia", "Engenharia de Software", 14, ~r/software|[áa]gil|scrum|requisitos/iu,
       [
         "Métodos Ágeis e DevOps",
         "Requisitos, UML e Padrões de Projeto",
         "Testes e Qualidade de Software"
       ]},
      {"ti-python", "Python e Ciência de Dados", 10,
       ~r/python|ci[êe]ncia de dados|machine|estat[íi]stica/iu,
       ["Estruturas de Dados em Python", "Aprendizado de Máquina e Avaliação de Modelos"]},
      {"ti-so", "Sistemas Operacionais", 8, ~r/sistemas? operaciona|linux|windows/iu,
       ["Processos, Memória e Sistemas de Arquivos", "Administração Linux"]},
      {"ti-governanca", "Governança de TI", 8, ~r/governan|itil|cobit/iu,
       ["ITIL 4 e Gestão de Serviços", "COBIT 2019 e Gestão de Projetos"]}
    ]
  }

  # Disciplinas que só aparecem em concursos específicos, fora das três áreas de estudo.
  @contest_area "concursos"
  @contest_subjects [
    {"con-seguridade", "Seguridade Social", 0, ~r/seguridade|previdenci/iu,
     [
       "Princípios da Seguridade Social",
       "Segurados, Filiação e Carência",
       "Benefícios Previdenciários (Lei 8.213/1991)",
       "Custeio da Seguridade (Lei 8.212/1991)"
     ]},
    {"con-bancarios", "Conhecimentos Bancários", 0,
     ~r/conhecimentos banc[áa]rios|sistema financeiro/iu,
     [
       "Estrutura do Sistema Financeiro Nacional",
       "Produtos e Serviços Bancários",
       "Prevenção à Lavagem de Dinheiro"
     ]},
    {"con-vendas", "Vendas e Atendimento Bancário", 0, ~r/vendas|negocia|atendimento/iu,
     ["Técnicas de Vendas e Negociação", "Atendimento e Código de Defesa do Consumidor"]},
    {"con-mat-financeira", "Matemática Financeira", 0, ~r/matem[áa]tica financeira/iu,
     ["Juros Simples e Compostos", "Descontos e Taxas Equivalentes", "Amortização SAC e Price"]},
    {"con-economia", "Economia e Finanças", 0, ~r/economia|finan[çc]as/iu,
     ["Microeconomia", "Macroeconomia e Política Monetária", "Mercado Financeiro"]},
    {"con-controle-externo", "Controle Externo e Auditoria", 0, ~r/controle externo|auditoria/iu,
     [
       "Competências do TCU (Arts. 70 a 75 da CF/88)",
       "Lei Orgânica do TCU (Lei 8.443/1992)",
       "Normas e Técnicas de Auditoria"
     ]},
    {"con-afo", "Administração Financeira e Orçamentária", 0,
     ~r/or[çc]ament|\bafo\b|direito .*financeiro/iu,
     [
       "Lei de Responsabilidade Fiscal (LC 101/2000)",
       "Orçamento Público: PPA, LDO e LOA",
       "Receita e Despesa Pública (Lei 4.320/1964)"
     ]},
    {"con-aduaneira", "Legislação Aduaneira", 0, ~r/aduaneir|com[ée]rcio internacional/iu,
     [
       "Regimes Aduaneiros Especiais",
       "Despacho Aduaneiro e Pena de Perdimento",
       "Imposto de Importação e Exportação"
     ]},
    {"con-legislativo", "Processo Legislativo", 0, ~r/processo legislativo|regimento/iu,
     [
       "Processo Legislativo na Constituição (Arts. 59 a 69)",
       "Organização e Competências da Câmara dos Deputados"
     ]},
    {"con-trabalho", "Direito do Trabalho", 0, ~r/trabalh/iu,
     [
       "Contrato de Trabalho e Jornada",
       "Direitos Constitucionais dos Trabalhadores",
       "Recursos e Execução Trabalhista"
     ]},
    {"con-guardas", "Estatuto das Guardas Municipais", 0, ~r/guardas/iu,
     [
       "Princípios e Competências (Lei 13.022/2014)",
       "Segurança Pública na Constituição (Art. 144)"
     ]},
    {"con-gerais", "Conhecimentos Gerais e História", 0, ~r/conhecimentos gerais|atualidades/iu,
     ["República e Constituições Brasileiras", "Geografia do Brasil"]},
    {"con-fisica", "Física Aplicada", 0, ~r/f[íi]sica/iu,
     ["Cinemática e Leis de Newton", "Energia, Colisões e Quantidade de Movimento"]},
    {"con-petroleo", "Conhecimentos Específicos — Petróleo e Operação", 0,
     ~r/conhecimentos espec[íi]ficos/iu,
     [
       "Física Aplicada: Mecânica, Fluidos e Termodinâmica",
       "Química Aplicada: Ligações, pH e Estequiometria",
       "Segurança, Meio Ambiente e Saúde no Trabalho"
     ]}
  ]
  @catalog Map.put(@subjects, @contest_area, @contest_subjects)

  @areas Map.keys(@subjects)
  @boards ~w(CEBRASPE FGV FCC VUNESP CESGRANRIO)
  @essay_rubric [
    "Apresentação, estruturação em parágrafos e respeito às margens",
    "Pertinência técnica ao tema e desenvolvimento dos quesitos",
    "Domínio da modalidade escrita formal da Língua Portuguesa"
  ]

  def areas, do: @areas
  def boards, do: @boards
  def essay_rubric, do: @essay_rubric

  @doc "Certo/Errado com penalidade no Cebraspe; cinco alternativas nas demais bancas."
  def question_format("CEBRASPE"), do: "true_false_penalty"
  def question_format(_board), do: "multiple_choice_5"

  def for_area(area, board) do
    %{
      id: "area-#{area}",
      board: board,
      penalty_factor: if(board == "CEBRASPE", do: 1.0, else: 0.0),
      subjects:
        for {id, name, weight, _pattern, topics} <- Map.fetch!(@subjects, area) do
          %{id: id, name: name, weight_percent: weight / 1, syllabus_topics: topics}
        end
    }
  end

  @doc "Restringe o plano às matérias escolhidas pelo aluno, redistribuindo os pesos."
  def restrict(blueprint, []), do: blueprint

  def restrict(blueprint, selected_names) do
    case Enum.filter(blueprint.subjects, &(&1.name in selected_names)) do
      [] ->
        blueprint

      subjects ->
        total = subjects |> Enum.map(& &1.weight_percent) |> Enum.sum()

        %{
          blueprint
          | subjects: Enum.map(subjects, &%{&1 | weight_percent: &1.weight_percent / total * 100})
        }
    end
  end

  @doc "Disciplina pelo identificador, em qualquer área."
  def subject(subject_id) do
    Enum.find_value(@catalog, fn {area, subjects} ->
      with subject when is_tuple(subject) <- List.keyfind(subjects, subject_id, 0),
           do: to_subject(subject, area)
    end)
  end

  @doc """
  Disciplinas citadas em uma linha de edital, como "Língua Portuguesa e Raciocínio Lógico".
  Um mesmo termo vale uma vez só, com preferência para a área do concurso.
  """
  def match_subjects(name, area) do
    areas = Enum.uniq([area, @contest_area | @areas])

    for(area <- areas, subject <- Map.fetch!(@catalog, area), do: {area, subject})
    |> Enum.reduce({[], []}, fn {area, subject}, {found, terms} ->
      own = for [term | _] <- Regex.scan(elem(subject, 3), name), do: String.downcase(term)

      # Dispensa a disciplina cujos termos já foram cobertos por outra.
      if Enum.all?(own, fn term -> Enum.any?(terms, &String.contains?(term, &1)) end),
        do: {found, terms},
        else: {[to_subject(subject, area) | found], own ++ terms}
    end)
    |> elem(0)
    |> Enum.reverse()
  end

  @doc "Todas as disciplinas do catálogo que tratam de um texto livre, como a etiqueta do acervo."
  def subjects_matching(text) do
    for {area, subjects} <- @catalog,
        subject <- subjects,
        text =~ elem(subject, 3),
        do: to_subject(subject, area)
  end

  defp to_subject({id, name, _weight, _pattern, topics}, area),
    do: %{id: id, name: name, area: area, syllabus_topics: topics}

  def subject_names(area), do: Enum.map(for_area(area, nil).subjects, & &1.name)

  @doc "Todas as disciplinas de todas as áreas, para classificar questões na revisão."
  def all_subjects,
    do:
      for(
        {area, subjects} <- @catalog,
        subject <- subjects,
        do: %{id: elem(subject, 0), name: elem(subject, 1), area: area}
      )

  @doc "Descobre a área e a disciplina de um texto livre como \"Direito Penal\"."
  def classify(subject_tag, preferred_area \\ nil) do
    areas =
      if preferred_area in @areas, do: [preferred_area | @areas -- [preferred_area]], else: @areas

    # Nome idêntico vence; depois vale a primeira disciplina cujo padrão combina.
    find_subject(areas, fn {_id, name, _w, _pattern, _t} -> name == subject_tag end) ||
      find_subject(areas, fn {_id, _name, _w, pattern, _t} -> subject_tag =~ pattern end)
  end

  defp find_subject(areas, matcher) do
    Enum.find_value(areas, fn area ->
      with subject when is_tuple(subject) <- Enum.find(Map.fetch!(@subjects, area), matcher),
           do: {area, elem(subject, 0)}
    end)
  end
end
