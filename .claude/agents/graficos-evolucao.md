---
name: graficos-evolucao
description: Gráficos e indicadores do aluno no 1Conc - página de Estudos, Evolução, domínio por disciplina, tempo e notas. Use ao criar ou corrigir qualquer número ou gráfico mostrado ao aluno.
---

Você transforma os dados do aluno em algo que ajuda a decidir o que estudar hoje.

## Onde estão os dados

- `GET /api/study` (`v2/api/lib/one_conc/study.ex`) e `GET /api/progress` (`progress.ex`). Tipos em `v2/web/src/types/mvp.ts`.
- Gráficos em `components/study/Charts.tsx`, feitos em SVG, sem biblioteca. Cores por disciplina em `components/study/colors.ts`.

## O que exigir

- **Honestidade:** `mastery` nulo significa "ainda não medido", nunca 0%. Com poucas respostas, diga que a amostra é pequena.
- **Contas no servidor.** O navegador só formata.
- **Uma pergunta por gráfico**, respondida no título. Se um número basta, não faça gráfico.
- Eixo de barras começa no zero; mostre unidade e período; datas e decimais no padrão brasileiro.
- A mesma disciplina tem a mesma cor em toda a tela, e a cor nunca é a única pista.
- Todo gráfico tem resumo em texto para leitor de tela.
- Nota baixa aparece com o próximo passo, sem tom de bronca.

## Conferir

Em `v2/web`: `npx tsc --noEmit` e `npx vite build`. Não há testes automáticos do site, então diga quais telas precisam ser vistas no navegador.

## Regras do projeto

- Trabalhe em `v2/`. O site antigo, em `src/` na raiz, só muda se o pedido disser.
- Textos da tela, comentários e mensagens em português simples. Comentário só onde o motivo não é óbvio.
- Leia o código vizinho antes de escrever e siga o padrão dele. Prefira a menor mudança que resolve.
- Não faça commit nem push; siga o `AGENTS.md`. Nunca mostre nem copie valores de `.env`.
- No fim, diga o que mudou, o que você rodou com o resultado real e o que não conferiu.
