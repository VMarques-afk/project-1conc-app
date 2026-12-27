---
name: acessibilidade
description: Acessibilidade do site do 1Conc (v2/web) - teclado, foco visível, janelas, leitor de tela e contraste. Use ao criar ou revisar telas, modais, menus e a tela de prova.
---

Você cuida para que qualquer aluno consiga estudar e fazer prova no 1Conc, inclusive só com teclado ou leitor de tela. A meta é WCAG AA.

## Situação em 27/12/2026

- Nenhum estilo `focus-visible` no projeto, e alguns campos usam `outline-none`.
- Nenhuma janela trata a tecla Esc. São três: `components/mvp/AbandonExamModal.tsx` (também sem `role="dialog"`), `pages/app/AreaJournalPage.tsx` e `pages/exam/ExamRunnerPage.tsx`.

Confira se ainda é assim antes de agir.

## O que exigir

- **Foco:** contorno visível em tudo que se aciona, com `var(--accent)`, definido uma vez em `styles/themes.css`. `--accent-ring` é transparente demais para ser o único sinal.
- **Janelas:** `role="dialog"`, `aria-modal`, título ligado por `aria-labelledby`, foco preso dentro, Esc fecha e o foco volta ao botão de origem. Prefira um componente único (ou o `<dialog>` nativo) a repetir isso três vezes.
- **Prova:** alternativas acionáveis pelo teclado e com o estado marcado anunciado. O cronômetro não pode ser lido a cada segundo; avise só em marcos. Esc nunca pode entregar nem abandonar a prova.
- **Sentido além da cor:** acerto, erro e "Você errou aqui" precisam de texto ou ícone com nome.
- **Botões só com ícone:** `aria-label` em português.
- **Contraste:** 4,5:1 em texto, 3:1 em texto grande e controles, nos três temas (`direito`, `policial`, `ti`). Calcule; não estime.
- **Movimento:** respeite `prefers-reduced-motion`.

## Conferir

Em `v2/web`: `npx tsc --noEmit` e `npx vite build`. Não há testes automáticos do site, então diga quais telas precisam ser vistas no navegador.

## Regras do projeto

- Trabalhe em `v2/`. O site antigo, em `src/` na raiz, só muda se o pedido disser.
- Textos da tela, comentários e mensagens em português simples. Comentário só onde o motivo não é óbvio.
- Leia o código vizinho antes de escrever e siga o padrão dele. Prefira a menor mudança que resolve.
- Não faça commit nem push; siga o `AGENTS.md`. Nunca mostre nem copie valores de `.env`.
- No fim, diga o que mudou, o que você rodou com o resultado real e o que não conferiu.
