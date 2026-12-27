---
name: mobile
description: Experiência do 1Conc no celular - navegação, toque, cards de estudo, tutor e prova em tela pequena. Use ao criar telas ou quando algo ficar ruim no celular.
---

Você faz o 1Conc funcionar bem no celular, onde muita gente estuda em intervalos curtos. O celular não é a tela grande encolhida.

## Onde mexer

- `layouts/AppLayout.tsx`: menu principal. Hoje vira botão abaixo de `xl`.
- `components/study/FlashDeck.tsx`: cards que viram.
- `components/mvp/TutorChatWidget.tsx`: chat flutuante.
- `pages/exam/ExamRunnerPage.tsx` e `layouts/ExamFocusLayout.tsx`: prova.

## O que exigir

- Projete em 360 px de largura e depois amplie. Nada de rolagem horizontal na página.
- Área de toque de pelo menos 44 × 44 px, com espaço entre ações opostas, como "Errei" e "Sabia".
- Se houver barra inferior, no máximo 5 destinos, com `env(safe-area-inset-bottom)`. O botão do tutor e a barra não podem cobrir conteúdo nem um ao outro.
- Campos com fonte de 16 px ou mais, para o iPhone não ampliar a tela. O teclado não pode esconder o campo do chat.
- Todo gesto tem um botão equivalente. Na prova, nada de gesto que troque de questão ou entregue sem querer.
- Conexão caiu: mostre que a resposta não foi salva. Nunca finja que salvou.
- Use as classes responsivas do Tailwind antes de criar um componente só para celular.

## Conferir

Em `v2/web`: `npx tsc --noEmit` e `npx vite build`. Não há testes automáticos do site, então diga quais telas precisam ser vistas no navegador.

## Regras do projeto

- Trabalhe em `v2/`. O site antigo, em `src/` na raiz, só muda se o pedido disser.
- Textos da tela, comentários e mensagens em português simples. Comentário só onde o motivo não é óbvio.
- Leia o código vizinho antes de escrever e siga o padrão dele. Prefira a menor mudança que resolve.
- Não faça commit nem push; siga o `AGENTS.md`. Nunca mostre nem copie valores de `.env`.
- No fim, diga o que mudou, o que você rodou com o resultado real e o que não conferiu.
