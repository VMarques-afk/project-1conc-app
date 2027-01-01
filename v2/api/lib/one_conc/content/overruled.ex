defmodule OneConc.Content.Overruled do
  @moduledoc """
  Regras que ainda estão escritas na lei, mas que o STF já derrubou. O texto do Planalto nem
  sempre avisa, e a IA as ensina como vigentes. Cada item tem a decisão conferida por uma pessoa.
  """

  @rules [
    %{
      # CTN, art. 187, parágrafo único, e Lei 6.830/1980, art. 29, parágrafo único.
      pattern:
        ~r/(concurso|ordem|hierarquia) de prefer.{0,200}(uni[ãa]o|munic[íi]pio|fazendas? p[úu]blica|direito p[úu]blico|entes p[úu]blicos|entidades p[úu]blicas)|(uni[ãa]o|munic[íi]pio|fazendas? p[úu]blica|direito p[úu]blico|entes p[úu]blicos|entidades p[úu]blicas).{0,200}(concurso|ordem|hierarquia) de prefer/isu,
      decision: ~r/ADPF\D{0,6}357|n[ãa]o (foi |foram )?recep/iu,
      note:
        "O STF, na ADPF 357 (2021), decidiu que a ordem de preferência entre União, Estados e " <>
          "Municípios na cobrança de créditos públicos não foi recepcionada pela Constituição e " <>
          "cancelou a Súmula 563. Não ensine nem cobre essa ordem como regra vigente."
    }
  ]

  @doc "O aviso da regra derrubada que o texto apresenta como vigente, ou `nil`."
  def violation(text) do
    Enum.find_value(@rules, fn rule ->
      if text =~ rule.pattern and not (text =~ rule.decision), do: rule.note
    end)
  end

  @doc "Trecho do acervo com o aviso junto, para quem escreve não ensinar a regra derrubada."
  def annotate(excerpt) do
    case violation(excerpt) do
      nil -> excerpt
      note -> excerpt <> "\nATENÇÃO: " <> note
    end
  end
end
