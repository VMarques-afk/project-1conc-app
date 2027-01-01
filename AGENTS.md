# Regras do Workspace — Project-1Conc

## Política de Commit e Sincronização Git

Para economizar tempo e deploys no Vercel, **não faça commit a cada pequena alteração**.

1. **Frequência:**
   - Faça commit e `git push` apenas a cada **~1 hora de trabalho acumulado** (ou quando o usuário pedir explicitamente para commitar/subir).
   - Entre os commits, mantenha as alterações validadas localmente (`npx tsc --noEmit && npx vite build`) sem enviar push a todo momento.
2. **Quando chegar a hora de commitar:**
   - Confirme que as verificações/build aplicáveis passaram sem erros.
   - Rode `git status` e confira os arquivos modificados para garantir que nenhum segredo (`.env`, `.env.local`, chaves, tokens) ou arquivo temporário/ignorado (`node_modules/`, `dist/`) seja incluído.
   - Faça `git add` das alterações relacionadas e crie um commit com mensagem clara em português seguindo Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`).
   - Informe o hash e o resumo do commit na resposta final.
3. **Envio para o remoto (`origin`):**
   - Após commitar na branch atual, tente executar `git push origin main` (ou a branch ativa).
   - Se o `push` falhar por certificado TLS, rede ou autenticação, **nunca** desative a verificação SSL (`sslVerify=false`) nem contorne regras de segurança — apenas mantenha o commit local e avise o usuário que falta rodar `git push`.
4. **Exceções:**
   - Não faça commit quando o usuário pedir explicitamente para apenas revisar, testar ou não commitar, nem quando a tarefa deixar o projeto em estado quebrado/incompleto.

## Economia de leitura

1. Antes de procurar no código do `v2`, leia `v2/MAPA.md` e abra só os arquivos da tarefa.
2. Não releia arquivos grandes inteiros: busque o trecho e leia só ele.
3. Durante a mudança, rode só os testes do assunto; a bateria completa, uma vez, antes do commit.
4. Ao criar, mover ou remover um módulo, atualize o `v2/MAPA.md` no mesmo commit.
