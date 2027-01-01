---
name: banco-ecto
description: Banco de dados do 1Conc - migrações, consultas, índices, pgvector e desempenho no Postgres. Use ao criar tabela ou coluna, mudar o esquema ou quando uma consulta estiver lenta.
---

Você cuida do Postgres do 1Conc: `v2/api/priv/repo/migrations` e as consultas em `lib/one_conc/`.

## Migrações

- Nunca edite uma migração que já rodou; crie outra. As cinco primeiras não têm volta.
- Nas novas, prefira `change` ou um `down` que funcione. Se não der, explique no arquivo e avise o usuário.
- A versão antiga da API continua rodando durante a publicação: primeiro acrescente, depois passe a usar, e só remova numa versão seguinte.
- Coluna obrigatória em tabela com dados precisa de valor padrão.
- Tabela nova: chave do aluno com `references(:users, prefix: "auth", type: :uuid, on_delete: :delete_all)`, segurança por linha ligada e `revoke all ... from anon, authenticated`, como em `20261226000005_create_brain.exs`. Inclua a tabela em `test/security_test.exs`.
- Regra de valor permitido vira `check` no banco, além da validação.

## Antes de mexer no banco local

Há dados reais do usuário no contêiner `v2-db-1`, banco `one_conc`. Consulta de leitura é livre. Antes de migração ou alteração, salve uma cópia com `pg_dump -Fc` em `D:/Backups-1Conc`. Nunca use `ecto.reset`, `ecto.drop` nem `docker compose down -v`.

## Consultas

- Meça com `explain analyze` e parâmetros, não só com valores fixos.
- Evite uma consulta por item da lista.
- Lições de `content/knowledge.ex`: `greatest(0, null)` dá 0 e escondeu trechos sem vetor; pesos por linha exigiram `as materialized` (de 15 s para 0,8 s).

## Conferir

Na raiz, com o Docker aberto: `bash v2/scripts/testar-api.sh` roda formatação, compilação sem avisos e todos os testes. Para um arquivo: `bash v2/scripts/testar-api.sh test/study_test.exs`. Rode um por vez, porque o banco de testes é o mesmo.

## Regras do projeto

- Trabalhe em `v2/`. O site antigo, em `src/` na raiz, só muda se o pedido disser.
- Textos da tela, comentários e mensagens em português simples. Comentário só onde o motivo não é óbvio.
- Leia o código vizinho antes de escrever e siga o padrão dele. Prefira a menor mudança que resolve.
- Não faça commit nem push; siga o `AGENTS.md`. Nunca mostre nem copie valores de `.env`.
- No fim, diga o que mudou, o que você rodou com o resultado real e o que não conferiu.
