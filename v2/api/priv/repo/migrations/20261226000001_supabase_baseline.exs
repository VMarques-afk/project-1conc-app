defmodule OneConc.Repo.Migrations.SupabaseBaseline do
  @moduledoc """
  Reaplica as 6 migrações originais do Supabase em um projeto NOVO.

  Trava de segurança: se as tabelas já existirem, a migração para. Isso impede que a
  versão 2 altere por engano o banco do site que está no ar.
  """
  use Ecto.Migration

  def up do
    if repo().query!("select to_regclass('public.past_real_exam_items')::text").rows != [[nil]] do
      raise """
      Este banco já contém as tabelas da versão atual do 1Conc.
      A versão 2 deve usar um projeto Supabase novo e separado. Nada foi alterado.
      """
    end

    :one_conc
    |> Application.app_dir("priv/repo/baseline")
    |> Path.join("*.sql")
    |> Path.wildcard()
    |> Enum.sort()
    |> Enum.each(fn path ->
      path |> File.read!() |> OneConc.SqlSplitter.split() |> Enum.each(&repo().query!/1)
    end)
  end

  def down, do: raise(Ecto.MigrationError, "A base do Supabase não pode ser desfeita por aqui.")
end
