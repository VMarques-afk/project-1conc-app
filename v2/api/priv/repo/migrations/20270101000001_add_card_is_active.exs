defmodule OneConc.Repo.Migrations.AddCardIsActive do
  use Ecto.Migration

  def change do
    alter table(:study_cards), do: add(:is_active, :boolean, null: false, default: true)
  end
end
