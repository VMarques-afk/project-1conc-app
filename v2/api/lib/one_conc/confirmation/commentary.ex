defmodule OneConc.Confirmation.Commentary do
  @moduledoc """
  Letras de alternativas dentro do comentário. As opções são embaralhadas depois que a IA
  escreve, então "a alternativa A está correta" passa a apontar para a opção errada. Aqui a
  letra do gabarito é trocada pela atual e as das outras viram "outra opção".
  """
  import Ecto.Query
  alias OneConc.Exams.Question
  alias OneConc.Repo

  @noun "(?i:alternativa|op[çc][ãa]o|letra)"
  @nouns "(?i:alternativas|op[çc][õo]es|letras)"
  @list "[A-E](?:(?:, ?| e | ou |/)[A-E])+"
  @verbs "(?:est[áa]|é|era|err|contr|ignor|viol|invert|confund|traz|descrev|afirm|trata|diz|vai|troc|apresent|mistur|omit|restring|peca|falha|também|extrapol|inclui|exig|neg|não|tenta|cria|generaliz|reproduz|sugere|limita|propõe|usa|fala|atribui|sustenta|admite|prevê|estabelece|permite|exclui|define|cita)"

  @claims [
    ~r/(?i:gabarito)(?i: correto| oficial)?(?i: é|:)?(?i: a| o)?(?i: alternativa| letra| op[çc][ãa]o)? *["'(]?([A-E])(?!\p{L})/u,
    ~r/(?i:(?:alternativa|resposta|op[çc][ãa]o) (?:correta|certa) é)(?i: a)?(?i: alternativa| letra| op[çc][ãa]o)? *["'(]?([A-E])(?!\p{L})/u,
    ~r/#{@noun} \(?([A-E])\)?,? (?i:(?:está|é|era)(?: a)?(?: única)?(?: resposta)? )?(?i:corret|cert)/u,
    ~r/#{@noun} ([A-E]) (?:reproduz|transcreve|traz a definição|(?:define|descreve|substitui|apresenta) (?:corretamente|adequadamente|com precisão|perfeitamente)|a única correta)/u,
    ~r/(?i:presente na|correspond\p{L}* (?:exatamente |precisamente )?(?:à|a)|chegamos à|representad[ao] (?:na|pela)|express[ao] na|resulta na|é o que traz a) #{@noun} *["'(]?([A-E])(?!\p{L})/u
  ]

  @doc "Letra que o comentário aponta como certa, ou `nil` se não disser ou se contradisser."
  def claimed(text) do
    letters = for regex <- @claims, [_, letter] <- Regex.scan(regex, text), do: letter

    case Enum.uniq(letters) do
      [letter] -> letter
      _none_or_many -> nil
    end
  end

  @doc "O comentário aponta como certa uma letra diferente do gabarito?"
  def contradicts?(text, correct) do
    Enum.any?(@claims, fn regex ->
      Enum.any?(Regex.scan(regex, text), fn [_, letter] -> letter != correct end)
    end)
  end

  @doc "`written` é a letra certa quando a IA escreveu; sem ela, vale a que o texto afirma."
  def relabel(text, correct, written \\ nil)
  def relabel(nil, _correct, _written), do: nil

  def relabel(text, correct, written) do
    written = written || claimed(text)
    # Em questão de anagrama, "a letra A" é a letra mesmo.
    noun = if text =~ ~r/anagrama|voga(l|is)|consoante/iu, do: "(?i:alternativa)", else: @noun

    text
    |> String.split(~r/(?<=[.!?]) +(?=[A-ZÀ-Ú])/u)
    |> Enum.map(&sentence(&1, correct, written, noun))
    |> Enum.reject(&(&1 == ""))
    |> Enum.join(" ")
  end

  defp sentence(text, correct, written, noun) do
    cond do
      not mentions?(text, noun) ->
        text

      # Sem saber qual letra era a certa, só dá para manter o que fala de opção errada.
      written == nil and
          not (text =~
                   ~r/incorret|errad|\berra|fals|contrari|ignora|viola|ao contrário|diferente|pegadinha/iu) ->
        ""

      true ->
        fixed =
          text
          |> replace_lists()
          |> replace_single(correct, written, noun)
          |> replace_bare(correct, written)

        if leftover?(fixed, correct, noun), do: "", else: fixed
    end
  end

  defp mentions?(text, noun) do
    text =~ ~r/#{noun} *["'(]?[A-E](?!\p{L})/u or text =~ ~r/#{@nouns} *\(?[A-E](?!\p{L})/u or
      text =~ ~r/(?<!\p{L})[Aa] [A-E],? #{@verbs}/u or
      text =~ ~r/^[A-E](?:\)|:| err| está |, [A-E] )/u or text =~ loose()
  end

  # "Na C, não se usa", "a pegadinha da A é", "invalidando a B".
  defp loose do
    ~r/(?:(?<!\p{L})([Nn]a|[Dd]a|[Pp]ela)|((?:invalid|elimin|refut|afast|descart)\p{L}* a)) ([A-E])(?=[,.;)]| é| está| e )/u
  end

  defp leftover?(text, correct, noun) do
    others = Enum.join(~w(A B C D E) -- [correct])

    text =~ ~r/#{noun} *["'(]?[#{others}](?!\p{L})/u or
      text =~ ~r/#{@nouns} *\(?[A-E](?!\p{L})/u or
      text =~ ~r/(?<!\p{L})[Aa] [#{others}],? #{@verbs}/u or
      text =~ ~r/^[A-E](?:\)|:| err| está |, [A-E] )/u or
      Enum.any?(Regex.scan(loose(), text), fn match -> List.last(match) != correct end)
  end

  defp replace_lists(text) do
    text = Regex.replace(~r/ *\((?i:como nas |nas )?#{@nouns} #{@list}\)/u, text, "")
    text = Regex.replace(~r/(#{@nouns}) *\(#{@list}\)/u, text, "\\1")

    Regex.replace(
      ~r/(?:(?<!\p{L})([Aa]s|[Nn]as|[Dd]as|[ÀàÁá]s|[Pp]elas) )?(?i:demais )?#{@nouns} #{@list}(?!\p{L})/u,
      text,
      fn _all, article -> swap(article, "outras opções") end
    )
  end

  defp replace_single(text, correct, written, noun) do
    Regex.replace(
      ~r/(?:(?<!\p{L})([Aa]|[Nn]a|[Dd]a|[Àà]|[Pp]ela) )?(#{noun}) *["'(]?([A-E])(?!\p{L})["')]?/u,
      text,
      fn _all, article, _noun, letter ->
        cond do
          letter != written -> swap(article, "outra opção")
          article == "" -> "alternativa #{correct}"
          true -> "#{article} alternativa #{correct}"
        end
      end
    )
  end

  defp replace_bare(text, correct, written) do
    text =
      Regex.replace(~r/(?<!\p{L})([Aa]) ([A-E])(?=,? #{@verbs})/u, text, fn _all, a, letter ->
        if letter == written, do: "#{a} alternativa #{correct}", else: swap(a, "outra opção")
      end)

    text =
      Regex.replace(loose(), text, fn _all, article, verb, letter ->
        cond do
          letter == written -> "#{article}#{verb} alternativa #{correct}"
          verb != "" -> String.replace_suffix(verb, " a", " outra opção")
          true -> swap(article, "outra opção")
        end
      end)

    text = Regex.replace(~r/^#{@list}(?= #{@verbs})/u, text, "Outras opções")

    Regex.replace(~r/^([A-E])(?= err| está )/u, text, fn _all, letter ->
      if letter == written, do: "A alternativa #{correct}", else: "Outra opção"
    end)
  end

  defp swap(article, words) do
    case String.downcase(article) do
      first when first in ["", "a", "as"] ->
        if article =~ ~r/^\p{Lu}/u, do: String.capitalize(words), else: words

      "n" <> _ ->
        prefix(article, "em ", words)

      "d" <> _ ->
        prefix(article, "de ", words)

      "p" <> _ ->
        prefix(article, "por ", words)

      _craseado ->
        prefix(article, "a ", words)
    end
  end

  defp prefix(article, preposition, words) do
    if article =~ ~r/^\p{Lu}/u,
      do: String.capitalize(preposition) <> words,
      else: preposition <> words
  end

  @doc """
  Corrige os comentários já gravados e guarda a versão anterior. Pode ser repetida: o que já
  está certo não muda. Com `dry_run: true`, só devolve o que mudaria.
  """
  def repair_all(opts \\ []) do
    questions =
      Repo.all(
        from q in Question,
          where: q.origin == "ia" and q.question_format != "true_false_penalty",
          where: not is_nil(q.official_commentary),
          select: %{
            id: q.id,
            correct: fragment("?[1]", q.correct_option_ids),
            text: q.official_commentary
          }
      )

    changes =
      for %{text: text} = q <- questions,
          fixed = relabel(text, q.correct),
          fixed != text,
          do: Map.put(q, :fixed, fixed)

    unless opts[:dry_run], do: Enum.each(changes, &store/1)
    changes
  end

  defp store(%{id: id, text: text, fixed: fixed}) do
    fixed = if String.length(fixed) < 25, do: nil, else: fixed

    Repo.transaction(fn ->
      Repo.insert_all("content_revisions", [
        %{
          id: Ecto.UUID.bingenerate(),
          kind: "questao",
          item_id: Ecto.UUID.dump!(id),
          reason: "letra trocada no comentário",
          before: %{official_commentary: text},
          after: %{official_commentary: fixed},
          inserted_at: DateTime.utc_now()
        }
      ])

      Repo.update_all(from(q in Question, where: q.id == ^id), set: [official_commentary: fixed])
    end)
  end
end
