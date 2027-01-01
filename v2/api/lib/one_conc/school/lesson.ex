defmodule OneConc.School.Lesson do
  @moduledoc """
  Capítulo de livro: cada página (bloco) ensina uma ideia com texto e figura e termina com uma
  pergunta. Quem erra recebe um reforço, com outra explicação e outra pergunta. No fim, um
  desafio decide se o aluno dominou aquele nível do tópico. A mesma aula serve a todos os alunos.
  """
  use OneConc.Schema

  schema "lessons" do
    field :subject_id, :string
    field :topic, :string
    field :depth, :string
    field :level, :integer, default: 1
    field :title, :string
    field :content, :map
    field :source_references, {:array, :string}, default: []
    field :chunk_ids, {:array, :binary_id}, default: []
    field :source_model, :string
    field :is_active, :boolean, default: true
    timestamps(updated_at: false)
  end

  @types ~w(escolha julgar completar ordenar)
  def task_types, do: @types

  # Aulas gravadas em outro formato são reescritas quando alguém as abre.
  @version 3
  def version, do: @version

  @figure_types ~w(fluxo ciclo lados mapa linha_do_tempo piramide cena)
  @people ~w(professora aluno aluna policial juiza advogado servidora medico cidadao cidada)
  @objects ~w(livro lei balanca escudo cadeado chave alerta certo errado documento assinatura
              dinheiro grafico calculadora calendario relogio computador rede nuvem banco_de_dados
              celular email predio casa cidade carro placa pessoas conversa lupa ideia alvo
              engrenagem mundo planta atomo energia lapis bandeira estrela)
  def figure_types, do: @figure_types
  def people, do: @people
  def objects, do: @objects

  @doc "Perguntas de cada página, na ordem em que aparecem: `{\"b1\", [{\"b1\", t}, {\"b1r1\", t}]}`."
  def pages(lesson) do
    for {block, n} <- Enum.with_index(lesson.content["blocks"], 1), task = block["task"] do
      extra =
        for {r, i} <- Enum.with_index(List.wrap(block["reinforcements"]), 1),
            do: {"b#{n}r#{i}", r["task"]}

      {"b#{n}", [{"b#{n}", task} | extra]}
    end
  end

  def block_tasks(lesson), do: Enum.flat_map(pages(lesson), &elem(&1, 1))

  @doc "O que pode ir ao navegador: nunca a resposta."
  def public(id, task),
    do: %{id: id, type: task["type"], prompt: task["prompt"], options: task["options"]}

  def challenge_tasks(lesson),
    do: for({task, n} <- Enum.with_index(lesson.content["challenge"], 1), do: {"d#{n}", task})

  @doc "Figura no formato gravado, ou `nil` se não der para desenhar."
  def build_figure(%{"type" => type, "title" => title, "items" => items})
      when type in @figure_types and is_binary(title) and is_list(items) do
    # Coisa não fala: um quadrinho com "Firewall" entre os personagens vira mapa.
    type =
      if type == "cena" and not Enum.all?(items, &person?/1), do: "mapa", else: type

    icons = if type == "cena", do: @people, else: @objects

    items =
      for %{"label" => label, "text" => text} = item <- items,
          is_binary(label) and is_binary(text) and String.trim(label) != "" do
        %{
          "icon" => if(item["icon"] in icons, do: item["icon"], else: hd(icons)),
          "label" => label |> String.trim() |> String.slice(0, 80),
          "text" => text |> String.trim() |> String.slice(0, 260)
        }
      end

    if length(items) in 2..6,
      do: %{"type" => type, "title" => String.trim(title), "items" => items}
  end

  def build_figure(_raw), do: nil

  # A IA às vezes dá um rosto qualquer ao objeto; o nome de quem fala denuncia.
  defp person?(%{"icon" => icon, "label" => label}) when is_binary(label),
    do: icon in @people and not (label =~ ~r/\d|firewall|servidor web|camada|protocolo|porta\b/iu)

  defp person?(_item), do: false

  # Os modelos às vezes escrevem um texto inteiro sem acentos ("nao", "investigacao").
  @unaccented ~r/(?<!\p{L})(nao|sao|tambem|voce|seguranca|licencas?|juridic[ao]s?|publicas|\p{L}+(cao|coes))(?!\p{L})/iu

  def unaccented?(text), do: length(Regex.scan(@unaccented, text)) > 2

  @doc "Há uma frase sem acentos no meio de um texto correto? Duas palavras na mesma frase bastam."
  def unaccented_part?(map) when is_map(map),
    do: Enum.any?(map, fn {_key, value} -> unaccented_part?(value) end)

  def unaccented_part?(list) when is_list(list), do: Enum.any?(list, &unaccented_part?/1)

  def unaccented_part?(text) when is_binary(text),
    do: length(Regex.scan(@unaccented, text)) > 1

  def unaccented_part?(_other), do: false

  @doc "Compara a resposta (números das opções, a partir de 1) com o gabarito."
  def correct?(task, answer), do: answer == task["answer"]

  @position ~r/(alternativa|op[çc][ãa]o)( corret[ao])?( é)?( a)? (primeir|segund|terceir|quart|(?-i:[A-E])\b|\d)|(primeira|segunda|terceira|quarta|última) (alternativa|op[çc][ãa]o)/iu

  @doc """
  Converte a tarefa escrita pela IA no formato gravado, com as opções embaralhadas, ou devolve
  `nil` se ela estiver malformada. Em "ordenar", a IA escreve as etapas já na ordem certa.
  """
  def build_task(%{"type" => type, "prompt" => prompt} = raw)
      when type in @types and is_binary(prompt) do
    options =
      raw["options"] |> List.wrap() |> Enum.filter(&is_binary/1) |> Enum.map(&String.trim/1)

    with true <- String.length(String.trim(prompt)) >= 8,
         # As opções são embaralhadas: "a terceira alternativa" passaria a apontar para outra.
         false <- "#{raw["hint"]} #{raw["explanation"]}" =~ @position,
         {options, answer} <- arrange(type, options, raw["correct"]) do
      %{
        "type" => type,
        "prompt" => String.trim(prompt),
        "options" => options,
        "answer" => answer,
        "hint" => text(raw["hint"]),
        "explanation" => text(raw["explanation"])
      }
    else
      _invalid -> nil
    end
  end

  def build_task(_raw), do: nil

  defp arrange("julgar", _options, correct) when correct in [1, 2],
    do: {["Certo", "Errado"], [correct]}

  defp arrange("ordenar", options, _correct) do
    if length(options) in 3..6 and distinct?(options) do
      shuffled = shuffle_until_different(options)
      {shuffled, Enum.map(options, fn o -> Enum.find_index(shuffled, &(&1 == o)) + 1 end)}
    end
  end

  defp arrange(type, options, correct)
       when type in ["escolha", "completar"] and is_integer(correct) do
    if length(options) in 2..5 and distinct?(options) and correct in 1..length(options) do
      right = Enum.at(options, correct - 1)
      shuffled = Enum.shuffle(options)
      {shuffled, [Enum.find_index(shuffled, &(&1 == right)) + 1]}
    end
  end

  defp arrange(_type, _options, _correct), do: nil

  defp distinct?(options), do: "" not in options and Enum.uniq(options) == options

  # Entregue já em ordem, a tarefa não teria graça.
  defp shuffle_until_different(options) do
    case Enum.shuffle(options) do
      ^options -> shuffle_until_different(options)
      shuffled -> shuffled
    end
  end

  defp text(value) when is_binary(value), do: String.trim(value)
  defp text(_missing), do: ""
end
