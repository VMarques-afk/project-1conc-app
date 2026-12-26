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

  def subject(area, subject_id),
    do: Enum.find(for_area(area, nil).subjects, &(&1.id == subject_id))

  def subject_names(area), do: Enum.map(for_area(area, nil).subjects, & &1.name)

  @doc "Todas as disciplinas de todas as áreas, para classificar questões na revisão."
  def all_subjects,
    do:
      for(
        area <- @areas,
        s <- for_area(area, nil).subjects,
        do: %{id: s.id, name: s.name, area: area}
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
