defmodule OneConc.Repo.Migrations.CreateNewsItems do
  use Ecto.Migration

  def up do
    create table(:news_items, primary_key: false) do
      add :id, :uuid, primary_key: true
      add :url, :text, null: false
      add :source, :text, null: false
      add :section, :text, null: false
      add :areas, {:array, :text}, null: false
      add :title, :text, null: false
      add :summary, :text, null: false
      add :paragraphs, {:array, :text}, null: false, default: []
      # Só existe foto com crédito de quem autoriza a reprodução.
      add :image_url, :text
      add :image_credit, :text
      add :published_at, :utc_datetime_usec, null: false
      timestamps(updated_at: false)
    end

    create unique_index(:news_items, [:url])
    create index(:news_items, [:published_at])

    create constraint(:news_items, :news_items_section,
             check: "section in ('governo', 'concursos')"
           )

    create constraint(:news_items, :news_items_image_credit,
             check: "(image_url is null) = (image_credit is null)"
           )

    execute("alter table public.news_items enable row level security")
    execute("revoke all on public.news_items from anon, authenticated")
  end

  def down, do: drop(table(:news_items))
end
