defmodule OneConc.School.Books do
  @moduledoc """
  A estante: um livro por disciplina do edital do aluno e os livros de base, com o que o ensino
  médio deixou para trás. Cada tópico é um capítulo, escrito como as aulas da trilha.
  """
  alias OneConc.Study

  @base [
    {"base-portugues", "Português do zero",
     [
       "Compreensão e interpretação de texto",
       "Coesão, coerência e conectivos",
       "Concordância verbal e nominal",
       "Regência verbal e uso da crase"
     ]},
    {"base-matematica", "Matemática do zero",
     [
       "Frações, razão, proporção e regra de três",
       "Porcentagem e juros simples e compostos",
       "Funções de 1º e 2º grau",
       "Análise combinatória e probabilidade"
     ]},
    {"base-logica", "Raciocínio lógico do zero",
     [
       "Proposições, conectivos e tabela-verdade",
       "Negação e equivalências lógicas"
     ]},
    {"base-redacao", "Redação passo a passo",
     [
       "Introdução, tese e planejamento",
       "Desenvolvimento dos argumentos e conclusão"
     ]},
    {"base-informatica", "Informática do dia a dia",
     [
       "Planilhas e fórmulas essenciais",
       "Internet, navegadores e segurança digital"
     ]},
    {"base-humanas", "História, geografia e atualidades",
     [
       "Constituições e República no Brasil",
       "Geopolítica, meio ambiente e economia global"
     ]},
    {"base-natureza", "Física, química e biologia",
     [
       "Cinemática, leis de Newton e energia",
       "Ecologia, células e genética básica",
       "Ligações químicas, pH e estequiometria"
     ]}
  ]

  def base,
    do:
      for(
        {id, name, topics} <- @base,
        do: %{id: id, name: name, area: "base", syllabus_topics: topics}
      )

  def base_subject(id), do: Enum.find(base(), &(&1.id == id))

  @doc "Disciplinas que o aluno pode abrir: as do plano dele e as de base."
  def for_student(profile),
    do:
      Enum.map(Study.subjects(profile), &Map.put(&1, :group, "edital")) ++
        Enum.map(base(), &Map.put(&1, :group, "base"))
end
