defmodule OneConc.Repo.Migrations.LockDownDirectAccess do
  @moduledoc """
  Fecha o acesso direto do navegador ao banco.

  Na versão atual, qualquer aluno autenticado pode inserir questões, editar leis e mudar
  perfis de banca pela API REST do Supabase. Aqui, os papéis públicos perdem todas as
  permissões: só o backend acessa os dados. A RLS continua ligada como segunda barreira.
  """
  use Ecto.Migration

  @write_policies [
    {"Insercao autenticada no acervo RAG", "knowledge_chunks"},
    {"Atualizacao autenticada de vigencia em knowledge_chunks", "knowledge_chunks"},
    {"Escrita autenticada em perfis de banca", "board_style_profiles"},
    {"Atualizacao autenticada em perfis de banca", "board_style_profiles"},
    {"Escrita autenticada em catalogo de editais", "catalog_exam_editais"},
    {"Escrita autenticada em provas reais passadas", "past_real_exam_items"},
    {"Escrita autenticada em benchmarks apice", "apex_synthetic_benchmarks"},
    {"Leitura e escrita autenticada em logs do agente", "autonomous_scout_runs"},
    {"Insercao autenticada de alertas legislativos", "legislative_daily_alerts"}
  ]

  def up do
    for {policy, table} <- @write_policies do
      execute(~s(drop policy if exists "#{policy}" on public.#{table}))
    end

    # A view rodava com privilégio do dono e ignorava a RLS da telemetria.
    execute("drop view if exists public.collective_topic_calibration")

    for object <- ~w(tables sequences functions) do
      execute("revoke all on all #{object} in schema public from anon, authenticated, public")

      execute(
        "alter default privileges in schema public revoke all on #{object} from anon, authenticated, public"
      )
    end
  end

  def down, do: raise(Ecto.MigrationError, "Não reabra o acesso direto ao banco.")
end
