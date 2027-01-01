# Mapa do v2

Leia isto antes de procurar no código. Vá direto ao arquivo da tarefa; não varra o projeto.
Ao criar, mover ou remover um módulo, atualize a linha dele aqui.

## API (`api/lib/one_conc/`)

| Assunto | Onde |
|---|---|
| Chamadas ao Gemini, modelos, recusas | `ai.ex`; modelos em `api/config/config.exs` |
| Limite diário em dólares e gasto | `ai/spend.ex`; preços em `api/config/runtime.exs` |
| Criar e conferir questões | `ai/question_generator.ex`, `workers/stock_questions.ex` |
| Cards | `study/cards.ex`, `workers/stock_cards.ex` |
| Capítulos: plano, escrita, conferência | `school/syllabus.ex`, `school/writer.ex`, `workers/lessons.ex` |
| Revisão final dos capítulos | `school/review.ex` (`pending/0`, `recheck/1`) |
| Formato do capítulo e das perguntas | `school/lesson.ex` |
| Trilha, progresso, nivelamento | `school.ex`, `school/placement.ex`, `school/professor.ex` |
| Plano de estudos e calendário | `study/plan.ex` (semana), `study/program.ex` (até a prova), `study.ex` |
| Leis e busca no acervo | `content/laws.ex`, `content/knowledge.ex`, `workers/sync_laws.ex` |
| Teses do STJ (dados abertos, CC BY) | `content/precedents.ex`; entram pelo `workers/sync_laws.ex` |
| Regras que o STF derrubou | `content/overruled.ex` |
| Motor de confirmação (só observa) | `confirmation.ex`, `workers/confirm_content.ex` |
| Cérebro, Gerente, alunos virtuais | `agents/brain.ex`, `agents/manager.ex`, `agents/virtual_student.ex` |
| Sala de alunos simulados (demonstração, na memória, sem IA) | `agents/classroom.ex` |
| Painel ao vivo | `agents/live.ex`; buscas externas registradas em `http.ex` |
| Provas e provas antigas | `exams.ex`, `exams/` |
| Rotas e respostas | `api/lib/one_conc_web/router.ex`, `controllers/`, `views.ex` |

## Site (`web/src/`)

Landing page: `pages/public/LandingPage.tsx` monta as partes de `landing/`; concursos, cores e textos
ficam só em `landing/scenarios.ts`; estilo escuro em `styles/landing.css`, preso à classe `.lp`.

Rotas em `routes/router.tsx`; chamadas em `services/api.ts`; tipos em `types/mvp.ts` e
`types/school.ts`; telas em `pages/app/`; menu em `layouts/AppLayout.tsx`. Telas do administrador:
`AdminLivePage`, `AdminAgentsPage`, `AdminPastExamsPage` e `AdminReviewPage`.

## Banco (principais tabelas)

`knowledge_chunks` (leis e acervo), `exam_questions` (em uso: `verificada_auto` e `aprovada`),
`study_cards` e `lessons` (em uso: `is_active`), `ai_usage_events`, `external_calls`, `oban_jobs`.
Horários em UTC; o dia de gasto vira à meia-noite de Brasília.

## Comandos (na pasta `v2`)

- Testes da API: `bash scripts/testar-api.sh [arquivo]`, um por vez.
- Site: em `web`, `npx tsc --noEmit && npx vite build`.
- Publicar no computador: `docker compose build api && docker compose up -d api`. Reiniciar a API
  interrompe capítulos em criação.
- Administrador local: `LOCAL_ADMIN_EMAIL` em `.env`, só com a entrada por e-mail.
- Nunca use `docker compose down -v`: apaga o banco.
