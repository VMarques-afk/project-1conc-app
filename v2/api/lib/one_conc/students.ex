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
      field :target_contest, :string
      field :exam_date, :date
      field :daily_minutes, :integer, default: 60
      timestamps(inserted_at: :created_at, type: :utc_datetime_usec)
    end

    # `integrity_score` e `diagnostic_completed` ficam de fora: só o servidor altera.
    def changeset(profile, attrs) do
      profile
      |> cast(
        attrs,
        ~w(full_name area target_concurso board level selected_subjects onboarding_completed
           target_contest exam_date daily_minutes)a,
        empty_values: []
      )
      |> validate_required([:full_name, :area, :board, :level])
      |> validate_length(:full_name, min: 1, max: 120)
      |> validate_length(:target_concurso, max: 160)
      |> validate_inclusion(:area, Blueprints.areas())
      |> validate_inclusion(:board, Blueprints.boards())
      |> validate_inclusion(:level, ~w(iniciante intermediario avancado))
      |> validate_number(:daily_minutes, greater_than_or_equal_to: 15, less_than_or_equal_to: 600)
      |> validate_change(:exam_date, fn :exam_date, date ->
        if Date.diff(date, OneConc.Students.today()) in 0..1826,
          do: [],
          else: [exam_date: "deve ser uma data futura, em até 5 anos"]
      end)
      |> follow_contest()
      |> keep_subjects_of_area()
    end

    # Escolher o concurso define banca, área e nome do alvo; mudar esses campos à mão desfaz o vínculo.
    defp follow_contest(changeset) do
      case fetch_change(changeset, :target_contest) do
        {:ok, id} when is_binary(id) ->
          case OneConc.Exams.Contests.fetch(id) do
            {:ok, contest} ->
              change(changeset,
                area: contest.area,
                board: contest.board,
                target_concurso: String.slice("#{contest.organ} — #{contest.role}", 0, 160)
              )

            _unknown ->
              add_error(changeset, :target_contest, "concurso não encontrado")
          end

        {:ok, nil} ->
          changeset

        :error ->
          if Enum.any?(~w(area board target_concurso)a, &Map.has_key?(changeset.changes, &1)),
            do: put_change(changeset, :target_contest, nil),
            else: changeset
      end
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
  def streak_days(user_id, today \\ nil) do
    today = today || today()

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

  @doc "Data de hoje no horário de Brasília."
  def today, do: brasilia_date(DateTime.utc_now())

  def brasilia_date(datetime), do: datetime |> DateTime.add(-3, :hour) |> DateTime.to_date()
end
