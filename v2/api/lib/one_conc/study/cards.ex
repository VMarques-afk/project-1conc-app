defmodule OneConc.Study.Cards do
  @moduledoc "Cards de estudo com repetição espaçada, ajustada ao tempo que falta para a prova."
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Repo

  defmodule Card do
    @moduledoc false
    use OneConc.Schema

    schema "study_cards" do
      field :subject_id, :string
      field :topic, :string
      field :kind, :string
      field :front, :string
      field :back, :string
      field :origin, :string
      field :source_references, {:array, :string}, default: []
      field :chunk_ids, {:array, :binary_id}, default: []
      field :content_hash, :string
      # Card com erro sai de uso, mas fica guardado.
      field :is_active, :boolean, default: true
      timestamps(updated_at: false)
    end

    def changeset(attrs) do
      %__MODULE__{}
      |> cast(
        attrs,
        ~w(subject_id topic kind front back origin source_references chunk_ids)a
      )
      |> validate_required(~w(subject_id topic kind front back origin)a)
      |> validate_inclusion(:kind, ~w(conceito regra pegadinha macete))
      |> validate_length(:front, min: 8, max: 300)
      |> validate_length(:back, min: 8, max: 900)
      |> put_hash()
      |> unique_constraint(:content_hash)
    end

    defp put_hash(%{valid?: false} = changeset), do: changeset

    defp put_hash(changeset) do
      text =
        String.downcase("#{get_field(changeset, :subject_id)}|#{get_field(changeset, :front)}")

      put_change(
        changeset,
        :content_hash,
        :crypto.hash(:sha256, text) |> Base.encode16(case: :lower)
      )
    end
  end

  # Dias até rever, conforme a quantidade de acertos seguidos.
  @intervals %{1 => 1, 2 => 3, 3 => 7, 4 => 15, 5 => 30}
  @retry_minutes 10

  @doc "Cards para estudar agora: os vencidos primeiro e depois os novos."
  def deck(user_id, subject_ids, limit \\ 20) do
    now = DateTime.utc_now()

    rows =
      from([c, r] in with_reviews(user_id, subject_ids),
        where: is_nil(r.due_at) or r.due_at <= ^now,
        order_by: [asc_nulls_last: r.due_at, asc: fragment("random()")],
        limit: ^limit,
        select: {c, r.box}
      )
      |> Repo.all()

    for {card, box} <- rows do
      card
      |> Map.take(~w(id subject_id topic kind front back origin source_references)a)
      |> Map.put(:box, box || 0)
    end
  end

  @doc """
  Total, vencidos, já aprendidos (3 acertos seguidos ou mais) e já vistos por disciplina.
  `strength`, de 0 a 1, é o quanto o aluno lembra dos cards que já viu.
  """
  def counts(user_id, subject_ids) do
    now = DateTime.utc_now()

    from([c, r] in with_reviews(user_id, subject_ids),
      group_by: c.subject_id,
      select:
        {c.subject_id,
         %{
           total: count(),
           due: filter(count(), is_nil(r.due_at) or r.due_at <= ^now),
           learned: filter(count(), r.box >= 4),
           reviewed: count(r.box),
           strength:
             type(
               avg(fragment("case when ? = 1 then 0 else 0.25 + 0.15 * ? end", r.box, r.box)),
               :float
             )
         }}
    )
    |> Repo.all()
    |> Map.new()
  end

  @doc "Cards que o aluno viu e ainda não lembra, do mais recente para o mais antigo."
  def missed(user_id, subject_ids, limit \\ 20) do
    from([c, r] in with_reviews(user_id, subject_ids),
      where: r.box == 1,
      order_by: [desc: r.reviewed_at],
      limit: ^limit,
      select: map(c, ~w(subject_id topic front)a)
    )
    |> Repo.all()
  end

  @doc "Registra a resposta do aluno e agenda a próxima revisão."
  def rate(user_id, card_id, rating, days_left) when rating in ~w(errei quase sabia) do
    with {:ok, id} <- Ecto.UUID.cast(card_id),
         true <- Repo.exists?(from c in Card, where: c.id == ^id) do
      Repo.transaction(fn ->
        key = [Ecto.UUID.dump!(user_id), Ecto.UUID.dump!(id)]

        box =
          case Repo.query!(
                 "select box from study_card_reviews where user_id = $1 and card_id = $2 for update",
                 key
               ).rows do
            [[box]] -> box
            [] -> 1
          end

        box = next_box(rating, box)
        now = DateTime.utc_now()
        due_at = due_at(rating, box, days_left, now)

        Repo.query!(
          """
          insert into study_card_reviews (user_id, card_id, box, due_at, reviewed_at)
          values ($1, $2, $3, $4, $5)
          on conflict (user_id, card_id) do update set
            box = $3, due_at = $4, reviewed_at = $5, reviews = study_card_reviews.reviews + 1
          """,
          key ++ [box, DateTime.to_naive(due_at), DateTime.to_naive(now)]
        )

        %{box: box, due_at: due_at}
      end)
    else
      _invalid -> {:error, :not_found}
    end
  end

  def rate(_user_id, _card_id, _rating, _days_left), do: {:error, :not_found}

  defp next_box("errei", _box), do: 1
  defp next_box("quase", box), do: box
  defp next_box("sabia", box), do: min(box + 1, 5)

  defp due_at("errei", _box, _days_left, now), do: DateTime.add(now, @retry_minutes, :minute)
  defp due_at("quase", _box, _days_left, now), do: DateTime.add(now, 1, :day)

  # Com a prova perto, o intervalo encolhe para caberem mais revisões antes dela.
  defp due_at("sabia", box, days_left, now) do
    days = @intervals[box]
    days = if days_left, do: min(days, max(1, div(days_left, 4))), else: days
    DateTime.add(now, days, :day)
  end

  @doc "Cria um card para cada trecho vigente do acervo. Não usa IA e pode ser repetido."
  def sync_library do
    rows =
      Repo.all(
        from k in "knowledge_chunks",
          # O texto da lei é fonte para a IA, mas um artigo inteiro não é um bom card.
          where: k.is_active and is_nil(k.law_id),
          select: %{
            id: type(k.id, :binary_id),
            subject: k.subject_tag,
            topic: k.topic_tag,
            source: k.source_reference,
            text: k.content_excerpt
          }
      )

    for row <- rows, subject <- Blueprints.subjects_matching(row.subject) do
      insert(%{
        subject_id: subject.id,
        topic: row.topic,
        kind: "regra",
        front: "O que você precisa lembrar sobre #{row.topic}?",
        back: row.text,
        origin: "acervo",
        source_references: [row.source],
        chunk_ids: [row.id]
      })
    end
    |> Enum.count(&match?({:ok, _}, &1))
  end

  def insert(attrs), do: attrs |> Card.changeset() |> Repo.insert()

  @doc "Cards por disciplina e tópico, para saber onde faltam."
  def stock(subject_ids) do
    from(c in current(),
      where: c.subject_id in ^subject_ids and c.origin == "ia",
      group_by: [c.subject_id, c.topic],
      select: {{c.subject_id, c.topic}, count()}
    )
    |> Repo.all()
    |> Map.new()
  end

  def fronts(subject_id, topic) do
    Repo.all(
      from c in Card,
        where: c.subject_id == ^subject_id and c.topic == ^topic,
        select: c.front,
        limit: 20
    )
  end

  defp with_reviews(user_id, subject_ids) do
    from c in current(),
      left_join: r in "study_card_reviews",
      on: r.card_id == type(c.id, :binary_id) and r.user_id == type(^user_id, :binary_id),
      where: c.subject_id in ^subject_ids
  end

  defp current do
    from c in Card,
      where: c.is_active,
      where:
        fragment(
          "not exists (select 1 from knowledge_chunks k where k.id = any(?) and not k.is_active)",
          c.chunk_ids
        )
  end
end
