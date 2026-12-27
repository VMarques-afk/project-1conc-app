defmodule OneConc.School.Lesson do
  @moduledoc """
  Aula em passos: cada bloco explica uma ideia e termina com uma mini tarefa; no fim, um
  desafio decide se o aluno dominou o tópico. A mesma aula serve a todos os alunos.
  """
  use OneConc.Schema

  schema "lessons" do
    field :subject_id, :string
    field :topic, :string
    field :depth, :string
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

  @doc "Mini tarefas dos blocos, como `{\"b1\", tarefa}`. Um bloco pode não ter tarefa."
  def block_tasks(lesson) do
    for {block, n} <- Enum.with_index(lesson.content["blocks"], 1),
        task = block["task"],
        do: {"b#{n}", task}
  end

  def challenge_tasks(lesson),
    do: for({task, n} <- Enum.with_index(lesson.content["challenge"], 1), do: {"d#{n}", task})

  @doc "Compara a resposta (números das opções, a partir de 1) com o gabarito."
  def correct?(task, answer), do: answer == task["answer"]

  @doc """
  Converte a tarefa escrita pela IA no formato gravado, com as opções embaralhadas, ou devolve
  `nil` se ela estiver malformada. Em "ordenar", a IA escreve as etapas já na ordem certa.
  """
  def build_task(%{"type" => type, "prompt" => prompt} = raw)
      when type in @types and is_binary(prompt) do
    options =
      raw["options"] |> List.wrap() |> Enum.filter(&is_binary/1) |> Enum.map(&String.trim/1)

    with true <- String.length(String.trim(prompt)) >= 8,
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
