defmodule OneConc.Workers.StockCards do
  @moduledoc """
  Cria cards de estudo: primeiro para as disciplinas que os alunos estão estudando, depois para
  os planos de todos os concursos, na frente dos alunos virtuais.

  Os do acervo são cópia fiel dos trechos. Os da IA passam por um segundo modelo, que descarta
  os que tiverem erro.
  """
  use Oban.Worker,
    queue: :stock,
    max_attempts: 1,
    unique: [period: :infinity, states: [:available, :scheduled]]

  require Logger
  alias OneConc.Agents.VirtualStudent
  alias OneConc.AI
  alias OneConc.Catalog.Blueprints
  alias OneConc.Content.{Knowledge, Overruled}
  alias OneConc.{Repo, Students, Study}
  alias OneConc.Study.Cards

  @batch 8

  @impl true
  def timeout(_job), do: :timer.minutes(14)

  @impl true
  def perform(_job) do
    Cards.sync_library()

    with true <- AI.configured?() and AI.Spend.background_room?(),
         {subject, topic} <- emptiest() || ahead() do
      generate(subject, topic)
    else
      _nothing_to_do -> {:cancel, "nada a criar agora"}
    end
  end

  # Um tópico só entra se ainda tiver menos da metade de um lote.
  defp emptiest do
    subjects = Students.Profile |> Repo.all() |> Enum.flat_map(&Study.subjects/1)
    stock = subjects |> Enum.map(& &1.id) |> Enum.uniq() |> Cards.stock()

    for(
      subject <- subjects,
      topic <- subject.syllabus_topics,
      Map.get(stock, {subject.id, topic}, 0) < div(@batch, 2),
      do: {subject, topic}
    )
    |> Enum.uniq_by(fn {subject, topic} -> {subject.id, topic} end)
    |> Enum.shuffle()
    |> List.first()
  end

  defp ahead do
    with {subject_id, topic} <- VirtualStudent.next_cards(@batch),
         do: {Blueprints.subject(subject_id), topic}
  end

  defp generate(subject, topic) do
    sources = Knowledge.search(subject.name, topic, 4)

    with {:ok, %{"cards" => raw}, writer} when is_list(raw) <-
           AI.json([%{text: prompt(subject, topic, sources)}],
             temperature: 0.5,
             purpose: "cards",
             schema:
               AI.list_schema(:cards, %{
                 kind: {:enum, ~w(conceito regra pegadinha macete)},
                 front: :string,
                 back: :string,
                 sources: {:list, :integer}
               }),
             timeout: 50_000,
             models: Application.fetch_env!(:one_conc, :ai_question_models)
           ),
         drafts =
           raw
           |> Enum.filter(
             &(is_map(&1) and Overruled.violation("#{&1["front"]} #{&1["back"]}") == nil)
           )
           |> Enum.take(@batch),
         {:ok, checked} <- verify(drafts, writer) do
      saved = Enum.count(checked, &save(&1, subject, topic, sources))
      Logger.info("Cards criados: #{saved} de #{subject.name} (#{topic})")
      %{} |> new(schedule_in: 5) |> Oban.insert!()
      :ok
    else
      error ->
        Logger.warning(
          "Cards não criados (#{subject.name}): #{inspect(error, printable_limit: 200)}"
        )

        {:cancel, "lote não gerado"}
    end
  end

  defp save(draft, subject, topic, sources) do
    used =
      for index <- List.wrap(draft["sources"]),
          is_integer(index) and index > 0,
          source = Enum.at(sources, index - 1),
          do: source

    match?(
      {:ok, _card},
      Cards.insert(%{
        subject_id: subject.id,
        topic: topic,
        kind: draft["kind"],
        front: draft["front"],
        back: draft["back"],
        origin: "ia",
        source_references: used |> Enum.map(& &1.source_reference) |> Enum.uniq(),
        chunk_ids: used |> Enum.map(& &1.id) |> Enum.uniq()
      })
    )
  end

  defp verify([], _writer), do: {:ok, []}

  defp verify(drafts, writer) do
    items =
      drafts
      |> Enum.with_index(1)
      |> Enum.map_join("\n\n", fn {card, n} ->
        "CARD #{n}\nPergunta: #{card["front"]}\nResposta: #{card["back"]}"
      end)

    prompt = """
    Confira cada card de estudo para concurso público no Brasil, com rigor.
    "correct" só é true se a resposta estiver certa, completa para a pergunta e vigente, sem
    lei, artigo, prazo ou decisão inventados e sem regra que o STF já derrubou. Card com texto
    sem acentos também é false. Na dúvida, use false.
    Responda só com este JSON: {"cards":[{"number":1,"correct":true}]}

    #{items}
    """

    case AI.json([%{text: prompt}],
           temperature: 0.0,
           purpose: "cards",
           schema: AI.list_schema(:cards, %{number: :integer, correct: :boolean}),
           thinking: "high",
           timeout: 120_000,
           patience: 2,
           models: AI.verifiers(writer)
         ) do
      {:ok, %{"cards" => answers}, _model} when is_list(answers) ->
        good = for %{"number" => n, "correct" => true} <- answers, into: MapSet.new(), do: n
        {:ok, for({card, n} <- Enum.with_index(drafts, 1), n in good, do: card)}

      {:ok, _unexpected, _model} ->
        {:error, :invalid_ai_response}

      error ->
        error
    end
  end

  defp prompt(subject, topic, sources) do
    """
    Crie #{@batch} cards de estudo sobre "#{topic}", da disciplina "#{subject.name}", para
    concurso público no Brasil. Cada card treina uma única ideia que costuma cair em prova.
    - "front": pergunta curta e direta, que faça lembrar a resposta (até 160 caracteres).
    - "back": resposta objetiva em 1 a 3 frases, com um exemplo quando ajudar.
    - "kind": "conceito", "regra", "pegadinha" (confusão comum) ou "macete" (técnica de memória).
      Varie os tipos.
    - "sources": números das fontes usadas (lista vazia se nenhuma).
    - Não invente lei, súmula, artigo, prazo ou decisão.
    - Escreva com suas palavras, sem copiar as fontes.
    - Não repita: #{Enum.join(Cards.fronts(subject.id, topic), " | ")}
    Responda só com este JSON:
    {"cards":[{"kind":"conceito","front":"...","back":"...","sources":[1]}]}

    FONTES:
    #{sources |> Enum.with_index(1) |> Enum.map_join("\n", fn {s, i} -> "[#{i}] #{s.source_reference}: #{s.content_excerpt}" end)}
    """
  end
end
