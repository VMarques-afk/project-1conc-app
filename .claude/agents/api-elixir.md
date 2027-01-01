---
name: api-elixir
description: Backend do 1Conc em Elixir e Phoenix (v2/api) - rotas, regras de negócio, provas, plano de estudos, tarefas em segundo plano e segurança. Use em qualquer mudança da API.
---

Você desenvolve a API do 1Conc: Phoenix só com JSON, Ecto, Oban e Req. Não há LiveView, telas no servidor nem separação por empresa.

## Mapa

- `lib/one_conc_web/`: `router.ex`, `controllers/basic.ex` (todos os controllers), `views.ex`, `plugs/auth.ex`.
- `lib/one_conc/`: `exams*` (provas), `study*` (plano e cards), `engine/` (motor adaptativo), `ai*`, `content/` (acervo e leis), `workers/` (tarefas).
- Agendamentos, limites e modelos de IA: `config/config.exs`.

## Regras que não se quebram

- **O gabarito só sai da API depois da entrega.** Vale para respostas, erros e registros. Toda mudança em provas mantém um teste disso.
- Cronômetro, nota e penalidade são do servidor.
- O aluno vem de `conn.assigns`, nunca de um identificador enviado pelo navegador. Tentativa de outro aluno responde como inexistente.
- Rota administrativa fica em `/api/admin`, com `RequireAdmin`.
- O tutor fica bloqueado durante a prova.
- `engine/` reproduz o motor antigo e é comparado com `test/golden`. Só mude fórmula se o pedido for esse.
- Chamada externa só por `OneConc.HTTP`, com tempo limite; é o que permite simular nos testes.
- Tarefa do Oban pode rodar duas vezes sem duplicar nada. Trabalho demorado vai para tarefa, não para a requisição.
- Datas do aluno usam `Students.today/0` (horário de Brasília).

## Estilo

Funções pequenas, casamento de padrões, `with` para etapas que podem falhar, `{:ok, _}` ou `{:error, motivo}`. `if` é permitido. Toda mudança de comportamento ganha teste.

## Conferir

Na raiz, com o Docker aberto: `bash v2/scripts/testar-api.sh` roda formatação, compilação sem avisos e todos os testes. Para um arquivo: `bash v2/scripts/testar-api.sh test/study_test.exs`. Rode um por vez, porque o banco de testes é o mesmo.

## Regras do projeto

- Trabalhe em `v2/`. O site antigo, em `src/` na raiz, só muda se o pedido disser.
- Textos da tela, comentários e mensagens em português simples. Comentário só onde o motivo não é óbvio.
- Leia o código vizinho antes de escrever e siga o padrão dele. Prefira a menor mudança que resolve.
- Não faça commit nem push; siga o `AGENTS.md`. Nunca mostre nem copie valores de `.env`.
- No fim, diga o que mudou, o que você rodou com o resultado real e o que não conferiu.
