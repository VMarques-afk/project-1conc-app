# 1Conc v2

Espelho do 1Conc com um backend próprio em Elixir. O projeto atual, na raiz do repositório, não foi alterado e não depende desta pasta.

```
Navegador (React na Vercel) → API Elixir/Phoenix (AWS São Paulo) → Supabase novo (Postgres + login)
                                          └→ Gemini
```

| Pasta | Conteúdo |
| --- | --- |
| `api/` | API, motor adaptativo, IA e tarefas agendadas |
| `web/` | Interface React |
| `infra/` | Terraform da AWS |

## Banco de questões

As provas saem do banco de questões. A API o abastece em segundo plano, a partir do acervo
(`knowledge_chunks`), em lotes de 10 conferidos por um segundo modelo. A meta por disciplina e o
limite diário ficam em `question_stock`, em `api/config/config.exs`. Cada concurso publicado em
`catalog_exam_editais` vira uma prova, com as disciplinas e os pesos de `blueprint_json`.

## O que mudou em relação ao projeto atual

- **Jornal.** A cada 2 horas a API lê os RSS da Agência Brasil, da Câmara e do Senado, que autorizam a reprodução com citação da fonte. Guarda só a abertura do texto e o link; foto, apenas com crédito das próprias agências. Não usa IA.
- **Provas no servidor.** Montagem, cronômetro, nota e penalidade são da API. O gabarito só chega ao navegador depois da entrega. Recarregar a página continua a prova.
- **Motor adaptativo em uso.** As mesmas fórmulas foram portadas para Elixir e comparadas com o motor em TypeScript em 30 cenários. O painel, o treino orientativo e o caderno de erros usam esse resultado.
- **IA conferida.** Cada questão gerada é resolvida uma segunda vez sem ver o gabarito; se a resposta divergir, é descartada. Redação sem nota válida mostra erro em vez de nota inventada. Há limite diário de uso por aluno.
- **Agentes exclusivos.** O Cérebro define prioridades, o Gerente cria um agente para cada concurso publicado, divide a verba diária e pausa quem produz mal. Cada agente segue as regras do próprio edital e banca, e as questões dele só entram na prova daquele concurso. Painel em `/admin/agentes`.
- **Escola.** Trilha pelo edital com aulas em passos, mini tarefas, desafio final e revisões. A profundidade depende dos dias até a prova e dos minutos por dia.
- **Provas antigas.** O administrador envia prova e gabarito oficiais em `/admin/provas-antigas`; as questões passam por aprovação e alimentam as provas, os agentes e as tendências do que costuma cair.
- **Controle de gasto.** Cada pedido à IA é registrado com autor, finalidade e tokens. Tetos em `config.exs` (`agents`, `question_stock`, `lesson_stock`); preços por modelo em `ai_prices`.
- **Tutor com fontes (desligado).** Responde consultando o acervo e fica bloqueado durante provas. Volta com `tutor_enabled: true`.
- **Leis e editais com revisão.** A tarefa automática só prepara rascunhos. Nada é publicado, e nenhuma lei é desativada, sem aprovação na página `/admin`.
- **Banco fechado.** O navegador não acessa tabelas; só a API acessa.
- **Sessão e erros.** O login se renova sozinho e falhas ao salvar aparecem na tela. Marcações de estudo ficam na conta, não no aparelho.
- **Exclusão de conta completa.** Excluir o usuário apaga também o histórico de respostas.

## Rodar no computador

Precisa de Docker e Node 22, além de um projeto Supabase novo para o login (passo 1 abaixo).

```bash
cp .env.example .env
```

```bash
docker compose up --build
```

Em outro terminal, dentro de `web/`, copie `.env.example` para `.env`, preencha e rode:

```bash
npm ci
```

```bash
npm run dev
```

A interface abre em `http://localhost:5173`.

No Supabase, autorize também `http://localhost:5173/login`. As senhas estão desativadas no site por enquanto: no ambiente local (`EMAIL_ONLY_LOGIN` no `docker-compose.yml`), quem já tem cadastro entra só com o e-mail e quem não tem recebe um link. Fora dele, todos entram pelo link. O painel de administrador sempre exige o link. O banco local começa sem questões: elas são geradas quando há `GEMINI_API_KEY` no `.env`, ou podem ser copiadas do projeto atual (só leitura):

```bash
docker compose exec -e LEGACY_SUPABASE_URL=https://PROJETO-ATUAL.supabase.co -e LEGACY_SUPABASE_KEY=CHAVE-PUBLICAVEL api bin/one_conc eval OneConc.Release.import_legacy
```

### Livros didáticos

Cada tópico é um capítulo de livro ilustrado, usado em **Materiais** e em **Minha trilha**. A IA escreve o texto, as perguntas e a descrição das figuras (`school/writer.ex`); os desenhos são feitos no site (`web/src/components/study/book`). Quem erra a pergunta da página recebe um reforço e outra pergunta. Ao mudar o formato, aumente `@version` em `school/lesson.ex`: os capítulos antigos são reescritos quando alguém os abre.

**Professor.** Cada tópico tem três níveis: Fundamentos, Aprofundamento e Nível de prova. O Professor (`school/professor.ex`, sem IA) mede o aluno pelas últimas respostas da matéria, escolhe o nível inicial, libera o seguinte quando o desafio é vencido e sugere voltar quando o aluno trava. O nivelamento (`school/placement.ex`) faz 10 perguntas do próprio banco, que se ajustam às respostas. A IA escreve um plano de ensino por tópico (`school/syllabus.ex`) e, a partir dele, os capítulos; um segundo modelo confere tudo, e o que ele reprova é reescrito ou descartado.

### Motor de confirmação

Barreira do Cérebro contra informação falsa ou inventada (`confirmation.ex` e `confirmation/`). Cada matéria tem o seu motor, com regras e limites próprios, em `confirmation/motors.ex`. Cinco checagens valem 1 ou 0 (fonte, trecho, prova, gabarito e comentário); um único zero bloqueia.

- **Direito:** um modelo que não escreveu a questão responde sem ver o gabarito, copia o trecho da lei e desmembra a afirmação; o código confere se cada trecho existe. O que passa enfrenta uma contestação: a IA tenta derrubar a resposta com as palavras da própria lei.
- **Raciocínio Lógico:** a IA só traduz o enunciado; quem resolve é o código, com tabela-verdade e contas exatas.
- **Carimbo:** o parecer vale para uma versão exata do texto, da lei e das regras (`version`). Mudou algo, a conferência é refeita. As tabelas `confirmations` e `content_revisions` não aceitam alteração nem exclusão.

**Provisório:** o motor só observa, e o resultado aparece em **Cérebro e agentes**. Falta dar motor às outras matérias, aos capítulos e aos cards, e só então ligar o bloqueio.

### Testes

O banco de testes é o mesmo contêiner. Com Elixir 1.18 instalado, em `api/`:

```bash
mix deps.get
```

```bash
mix precommit
```

O GitHub roda os mesmos testes a cada envio que altere `v2/`.

## Colocar no ar

### 1. Supabase novo

Crie um projeto **novo** na região São Paulo. As migrações se recusam a rodar em um banco que já tenha as tabelas do projeto atual.

1. Em **Authentication → URL Configuration**, coloque o endereço do site e autorize `https://SEU-SITE/login`.
2. Em **Authentication**, mantenha a confirmação de e-mail ligada e configure um SMTP próprio. Sem ele, os links de entrada quase não são enviados: o e-mail padrão do Supabase é só para testes.
3. Em **Connect**, copie o endereço do **Session pooler** (porta 5432). Não use o Transaction pooler (porta 6543), que é incompatível com as tarefas agendadas.
4. Em **Database → Settings → SSL**, baixe o certificado.

Confira se o plano contratado inclui backup automático antes de receber alunos reais.

### 2. AWS

Você precisa de um domínio para a API (por exemplo `api.seudominio.com.br`) com certificado validado no AWS Certificate Manager, em `sa-east-1`.

Grave cada segredo no Parameter Store como `SecureString`. Eles nunca passam pelo Git nem pelo Terraform.

| Nome | Valor |
| --- | --- |
| `/one-conc/env/DATABASE_URL` | Endereço do Session pooler, com a senha |
| `/one-conc/env/DATABASE_CA_CERT` | Conteúdo do certificado baixado |
| `/one-conc/env/SECRET_KEY_BASE` | Resultado de `openssl rand -base64 64`, em uma linha |
| `/one-conc/env/SUPABASE_URL` | `https://SEU-PROJETO.supabase.co` |
| `/one-conc/env/GEMINI_API_KEY` | Chave do Gemini |
| `/one-conc/env/CORS_ORIGINS` | Endereço do site, sem barra no final |
| `/one-conc/env/ALERT_WEBHOOK_URL` | Opcional: recebe avisos de tarefas que falharam |

Em `infra/`, copie `terraform.tfvars.example` para `terraform.tfvars`, preencha e crie a estrutura ainda sem máquinas:

```bash
terraform init
```

```bash
terraform apply -var instance_count=0
```

Depois:

1. Aponte o domínio da API (CNAME) para `api_dns_target`.
2. No GitHub, crie a variável de Actions `AWS_DEPLOY_ROLE_ARN` com o valor de `deploy_role_arn`.
3. Com a v2 na branch `main`, rode a ação **V2 - Publicar API na AWS**.
4. Rode `terraform apply` de novo, agora sem o `-var`, para ligar a máquina.
5. Confirme o e-mail de inscrição nos alarmes.

As próximas versões só precisam da ação do GitHub. A máquina nova sobe antes de a antiga sair e, se falhar, a antiga continua. Por isso, uma migração nunca deve apagar algo que a versão anterior ainda usa.

O arquivo `terraform.tfstate` descreve a sua estrutura: guarde-o em local seguro ou configure um backend S3.

### 3. Site na Vercel

Crie um **segundo** projeto apontando para o mesmo repositório, com *Root Directory* `v2/web`, e preencha as três variáveis de `web/.env.example`.

### 4. Administrador e conteúdo

Depois de criar sua conta no site, rode no SQL Editor do Supabase novo e entre novamente:

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role": "admin"}'
where email = 'SEU-EMAIL';
```

Para copiar questões, acervo, editais e alertas do projeto atual, abra a máquina pelo Session Manager e rode o comando abaixo. Ele só lê o projeto atual e pode ser repetido.

```bash
sudo docker exec -e LEGACY_SUPABASE_URL=https://PROJETO-ATUAL.supabase.co -e LEGACY_SUPABASE_KEY=CHAVE-PUBLICAVEL api bin/one_conc eval OneConc.Release.import_legacy
```

Questões que a versão atual gerou por IA entram como pendentes e precisam de aprovação em `/admin`. Contas e resultados de alunos não são copiados.

## Operação

- **Logs:** CloudWatch, grupo `/one-conc/api`.
- **Alarmes por e-mail:** nenhuma máquina saudável por 3 minutos, ou mais de 10 erros em 5 minutos.
- **Saúde:** `/health/live` (processo) e `/health/ready` (processo e banco).
- **Máquina com defeito:** é trocada sozinha. Com `instance_count = 1`, a API fica alguns minutos fora do ar; com `2`, continua.
