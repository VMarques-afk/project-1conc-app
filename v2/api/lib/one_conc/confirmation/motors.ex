defmodule OneConc.Confirmation.Motors do
  @moduledoc """
  Um motor por matéria: cada uma tem o seu jeito de provar, as suas regras e os seus limites.
  A base (`Law`, `Logic`) é comum, para uma correção valer para todas.

  Provisório: só Direito e Raciocínio Lógico têm motor. As demais matérias aparecem no painel
  como "sem motor" até ganharem o delas. Mudou uma regra? Suba a `version`: os carimbos
  antigos daquela matéria deixam de valer e tudo é conferido de novo.
  """
  alias OneConc.Confirmation.{Law, Logic}

  @law %{engine: Law, version: 4, min_quote: 12}

  @motors %{
    "dir-constitucional" =>
      Map.put(@law, :rules, [
        "Competência privativa, exclusiva, comum e concorrente não são a mesma coisa.",
        "Se o trecho traz exceção que muda a resposta, a questão que a ignora é ambígua."
      ]),
    "dir-administrativo" =>
      Map.put(@law, :rules, [
        "Prazo e quórum valem só para a lei que os prevê: não os transporte de outra.",
        "Princípio ou classificação de doutrina sem trecho de lei não está provado."
      ]),
    "pol-const-adm" =>
      Map.put(@law, :rules, [
        "Prazo e quórum valem só para a lei que os prevê: não os transporte de outra."
      ]),
    "dir-penal" =>
      Map.put(@law, :rules, [
        "Confira a pena, a espécie (reclusão ou detenção) e as causas de aumento no trecho.",
        "Não use analogia contra o réu."
      ]),
    "pol-penal" =>
      Map.put(@law, :rules, [
        "Confira a pena, a espécie (reclusão ou detenção) e as causas de aumento no trecho.",
        "Prazo de lei especial prevalece sobre o do Código de Processo Penal."
      ]),
    "dir-processual-penal" =>
      Map.put(@law, :rules, [
        "Prazo de lei especial prevalece sobre o do Código de Processo Penal.",
        "Entendimento de tribunal sem trecho nas fontes não está provado."
      ]),
    "dir-civil-cpc" =>
      Map.put(@law, :rules, [
        "Não confunda prescrição com decadência nem prazo do Código Civil com o do CPC."
      ]),
    "dir-tributario" =>
      Map.put(@law, :rules, [
        "Confira as exceções à anterioridade e à legalidade antes de aceitar a regra geral."
      ]),
    "dir-etica-oab" =>
      Map.put(@law, :rules, [
        "Vale o Estatuto da Advocacia. Regra do Código de Ética sem trecho não está provada."
      ]),
    "con-trabalho" =>
      Map.put(@law, :rules, [
        "Se a Constituição e a CLT trouxerem números diferentes, vale a Constituição."
      ]),
    "pol-rlm" => %{engine: Logic, version: 4, rules: []}
  }

  def fetch(subject_id), do: Map.fetch(@motors, subject_id)
  def all, do: @motors
end
