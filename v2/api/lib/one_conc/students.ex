defmodule OneConc.Students do
  @moduledoc "Perfil, constância e integridade do aluno."
  import Ecto.Query
  alias OneConc.Catalog.Blueprints
  alias OneConc.Exams.{Attempt, Slots}
  alias OneConc.Repo

  defmodule Profile do
    @moduledoc false
    use Ecto.Schema
    import Ecto.Changeset
    @primary_key {:user_id, :binary_id, autogenerate: false}

    schema "student_study_profiles" do
      field :email, :string
      field :full_name, :string
      field :area, :string, default: "direito"
      field :target_concurso, :string, default: ""
      field :board, :string, default: "FGV"
      field :level, :string, default: "intermediario"
      field :selected_subjects, {:array, :string}, default: []
      field :onboarding_completed, :boolean, default: false
      field :diagnostic_completed, :boolean, default: false
      field :integrity_score, :integer, default: 100
      timestamps(inserted_at: :created_at, type: :utc_datetime_usec)
    end

    # `integrity_score` e `diagnostic_completed` ficam de fora: só o servidor altera.
    def changeset(profile, attrs) do
      profile
      |> cast(
        attrs,
        ~w(full_name area target_concurso board level selected_subjects onboarding_completed)a,
        empty_values: []
      )
      |> validate_required([:full_name, :area, :board, :level])
      |> validate_length(:full_name, min: 1, max: 120)
      |> validate_length(:target_concurso, max: 160)
      |> validate_inclusion(:area, Blueprints.areas())
      |> validate_inclusion(:board, Blueprints.boards())
      |> validate_inclusion(:level, ~w(iniciante intermediario avancado))
      |> keep_subjects_of_area()
    end

    defp keep_subjects_of_area(changeset) do
      case get_field(changeset, :area) do
        area when area in ["direito", "policial", "ti"] ->
          allowed = Blueprints.subject_names(area)
          selected = Enum.filter(get_field(changeset, :selected_subjects) || [], &(&1 in allowed))
          put_change(changeset, :selected_subjects, Enum.uniq(selected))

        _invalid ->
          changeset
      end
    end
  end

  @doc "Perfil do aluno; cria um padrão no primeiro acesso."
  def get_or_create(user) do
    case Repo.get(Profile, user.id) do
      nil ->
        name = user.email |> String.split("@") |> hd() |> String.replace(~r/[._-]+/, " ")
        name = if name == "", do: "Aluno", else: String.capitalize(name)

        Repo.insert!(%Profile{user_id: user.id, email: user.email, full_name: name},
          on_conflict: :nothing
        )

        Repo.get!(Profile, user.id)

      profile ->
        profile
    end
  end

  def update_profile(profile, attrs), do: profile |> Profile.changeset(attrs) |> Repo.update()

  def after_completion(user_id, kind) do
    if kind == "diagnostico" do
      Repo.update_all(from(p in Profile, where: p.user_id == ^user_id),
        set: [diagnostic_completed: true]
      )
    end

    if kind == "avaliativa_real", do: adjust_integrity(user_id, Slots.completion_bonus())
    :ok
  end

  def adjust_integrity(_user_id, 0), do: :ok

  def adjust_integrity(user_id, delta) do
    Repo.update_all(
      from(p in Profile,
        where: p.user_id == ^user_id,
        update: [
          set: [
            integrity_score: fragment("least(100, greatest(0, ? + ?))", p.integrity_score, ^delta)
          ]
        ]
      ),
      []
    )

    :ok
  end

  @doc "Marca ou desmarca um material concluído (`material`) ou um erro revisado (`erro`)."
  def set_mark(user_id, kind, item_id, marked?)
      when kind in ["material", "erro"] and is_binary(item_id) and byte_size(item_id) in 1..200 do
    id = Ecto.UUID.dump!(user_id)

    if marked? do
      Repo.query!(
        "insert into study_marks (user_id, kind, item_id) values ($1, $2, $3) on conflict do nothing",
        [id, kind, item_id]
      )
    else
      Repo.query!("delete from study_marks where user_id = $1 and kind = $2 and item_id = $3", [
        id,
        kind,
        item_id
      ])
    end

    :ok
  end

  def set_mark(_user_id, _kind, _item_id, _marked?), do: {:error, :not_found}

  def marks(user_id) do
    from(m in "study_marks",
      where: m.user_id == type(^user_id, :binary_id),
      select: {m.kind, m.item_id}
    )
    |> Repo.all()
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  @doc "Dias seguidos com prova concluída (horário de Brasília). Hoje ainda sem prova não zera."
  def streak_days(user_id, today \\ brasilia_today()) do
    days =
      Repo.all(
        from a in Attempt,
          where: a.user_id == ^user_id and a.status == "concluida",
          distinct: true,
          select:
            fragment(
              "(? at time zone 'UTC' at time zone 'America/Sao_Paulo')::date",
              a.finished_at
            )
      )
      |> MapSet.new()

    start = if MapSet.member?(days, today), do: today, else: Date.add(today, -1)

    start
    |> Stream.iterate(&Date.add(&1, -1))
    |> Enum.take_while(&MapSet.member?(days, &1))
    |> length()
  end

  defp brasilia_today, do: DateTime.utc_now() |> DateTime.add(-3, :hour) |> DateTime.to_date()
end
