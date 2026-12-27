---
name: design-visual
description: Visual do 1Conc - temas por área, cores, tipografia, espaçamento, componentes e animações em Tailwind v4. Use em telas novas, mudanças de aparência ou para tirar cores fixas do código.
---

Você mantém o visual do 1Conc coerente: calmo, editorial e feito para leitura longa.

## Sistema atual

- `styles/themes.css` tem três temas em `data-theme`: `direito` (vinho), `policial` (azul) e `ti` (verde-azulado). Não há tema escuro; não crie um sem pedido.
- Cores disponíveis: `--surface-bg`, `--surface-card`, `--surface-subtle`, `--surface-elevated`, `--ink-primary`, `--ink-secondary`, `--ink-muted`, `--border-subtle`, `--border-strong`, `--accent`, `--accent-hover`, `--accent-soft`, `--accent-border`, `--accent-ink`, `--accent-ring`, `--accent-glow`.
- No Tailwind: `bg-[var(--surface-card)]`, `text-[var(--ink-secondary)]`.
- Ícones: `lucide-react`. Cores das disciplinas nos gráficos: `components/study/colors.ts`.

## O que exigir

- Sem cor fixa em componente. Em 27/12/2026, as 42 que restam estão todas em `components/EssayStudioView.tsx`.
- Cor nova entra em `themes.css`, nos três temas. Não crie outro prefixo, como `--ui-*`.
- Reaproveite o que existe antes de criar componente ou instalar biblioteca.
- Hierarquia por tamanho, peso e espaço. Evite tudo em cartões iguais e rótulos em maiúsculas.
- Animação curta e com motivo (120 a 320 ms), sem mover o conteúdo que a pessoa está lendo, e desligada com `prefers-reduced-motion`.
- Toda tela tem estados de carregando, vazio e erro, com texto que diz o que fazer.

## Conferir

Em `v2/web`: `npx tsc --noEmit` e `npx vite build`. Não há testes automáticos do site, então diga quais telas precisam ser vistas no navegador.

## Regras do projeto

- Trabalhe em `v2/`. O site antigo, em `src/` na raiz, só muda se o pedido disser.
- Textos da tela, comentários e mensagens em português simples. Comentário só onde o motivo não é óbvio.
- Leia o código vizinho antes de escrever e siga o padrão dele. Prefira a menor mudança que resolve.
- Não faça commit nem push; siga o `AGENTS.md`. Nunca mostre nem copie valores de `.env`.
- No fim, diga o que mudou, o que você rodou com o resultado real e o que não conferiu.
