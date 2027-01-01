defmodule OneConc.Agents do
  @moduledoc """
  Hierarquia de agentes: Cérebro (`Brain`) → Gerente (`Manager`) → um agente por concurso e
  banca (`Agent`), cada um preso às próprias regras (`Rules`).
  """
  alias OneConc.Agents.{Agent, Manager}
  alias OneConc.Repo

  @doc "Agente dono de uma prova de concurso; `nil` nas provas gerais da área."
  def for_slot("concurso-" <> slug) do
    Repo.get_by(Agent, contest_slug: slug) ||
      (
        # Concurso recém-publicado: o Gerente contrata na hora.
        Manager.sync()
        Repo.get_by(Agent, contest_slug: slug)
      )
  end

  def for_slot(_general), do: nil
end
