defmodule OneConc.Exams.Question do
  @moduledoc "Questão do banco, com origem (prova real ou IA) e situação de revisão."
  use OneConc.Schema

  @formats ~w(multiple_choice_5 multiple_choice_4 true_false_penalty)
  @usable ~w(verificada_auto aprovada)

  schema "exam_questions" do
    field :board, :string
    field :organ, :string
    field :exam_year, :integer
    field :subject_tag, :string
    field :topic_tag, :string
    field :question_format, :string
    field :statement, :string
    field :options, {:array, :map}
    field :correct_option_ids, {:array, :string}
    field :official_commentary, :string
    field :word_count, :integer
    field :style_tags, {:array, :string}, default: []
    field :content_hash, :string
    field :origin, :string
    field :review_status, :string, default: "pendente"
    field :area, :string
    field :subject_id, :string
    field :difficulty_b, :float, default: 0.3
    field :discrimination_a, :float, default: 1.2
    field :source_references, {:array, :string}, default: []
    field :source_model, :string
    # Dono da questão: só a prova do próprio concurso a usa.
    field :agent_id, :binary_id
    field :past_exam_id, :binary_id
    field :reviewed_by, :binary_id
    field :reviewed_at, :utc_datetime_usec
    timestamps(inserted_at: :created_at, updated_at: false)
  end

  @fields ~w(board organ exam_year subject_tag topic_tag question_format statement options
             correct_option_ids official_commentary style_tags origin review_status area
             subject_id difficulty_b discrimination_a source_references source_model agent_id)a

  def usable_statuses, do: @usable
  def formats, do: @formats

  @doc """
  Única porta de entrada do banco. Gabarito ausente ou inválido é ERRO: a versão antiga
  assumia "A" e gravava uma questão errada.
  """
  def changeset(attrs) do
    %__MODULE__{}
    |> cast(attrs, @fields)
    |> validate_required(
      @fields -- ~w(official_commentary source_model area subject_id agent_id)a
    )
    |> validate_inclusion(:question_format, @formats)
    |> validate_length(:statement, min: 25, max: 8000)
    |> validate_number(:difficulty_b, greater_than_or_equal_to: -2.5, less_than_or_equal_to: 2.5)
    |> normalize_options()
    |> validate_options()
    |> put_derived()
    |> unique_constraint(:content_hash, name: :past_real_exam_items_content_hash_key)
  end

  def content_hash(board, statement) do
    normalized =
      "#{board}|#{statement}"
      |> String.downcase()
      |> String.replace(~r/\s+/u, " ")
      |> String.trim()

    :crypto.hash(:sha256, normalized) |> Base.encode16(case: :lower)
  end

  defp normalize_options(changeset) do
    changeset
    |> update_change(:options, fn options ->
      Enum.map(options, fn option ->
        %{
          "id" => option |> value("id") |> String.upcase(),
          "text" => value(option, "text")
        }
      end)
    end)
    |> update_change(:correct_option_ids, fn ids ->
      Enum.map(ids, &(&1 |> String.trim() |> String.upcase()))
    end)
  end

  defp value(option, key), do: option |> Map.get(key) |> to_string() |> String.trim()

  defp validate_options(%{valid?: false} = changeset), do: changeset

  defp validate_options(changeset) do
    options = get_field(changeset, :options)
    ids = Enum.map(options, & &1["id"])
    texts = Enum.map(options, &String.downcase(&1["text"]))
    correct = get_field(changeset, :correct_option_ids)

    cond do
      ids != expected_ids(get_field(changeset, :question_format)) ->
        add_error(changeset, :options, "alternativas não seguem o formato da questão")

      Enum.any?(texts, &(&1 == "")) or Enum.uniq(texts) != texts ->
        add_error(changeset, :options, "alternativas vazias ou repetidas")

      not match?([_one], correct) or hd(correct) not in ids ->
        add_error(changeset, :correct_option_ids, "gabarito ausente ou inválido")

      true ->
        changeset
    end
  end

  defp expected_ids("true_false_penalty"), do: ~w(C E)
  defp expected_ids("multiple_choice_4"), do: ~w(A B C D)
  defp expected_ids("multiple_choice_5"), do: ~w(A B C D E)

  defp put_derived(%{valid?: false} = changeset), do: changeset

  defp put_derived(changeset) do
    statement = get_field(changeset, :statement)
    texts = [statement | Enum.map(get_field(changeset, :options), & &1["text"])]
    words = texts |> Enum.join(" ") |> String.split() |> length()

    changeset
    |> put_change(:word_count, words)
    |> put_change(:content_hash, content_hash(get_field(changeset, :board), statement))
  end
end
