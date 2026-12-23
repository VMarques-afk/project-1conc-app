# Regras do Workspace — Project-1Conc

## Auto-Commit e Sincronização Git

Sempre que concluir uma tarefa que crie, edite ou remova arquivos do projeto:

1. **Verifique antes de commitar:**
   - Quando houver alterações de código, confirme que as verificações/build aplicáveis passaram sem erros.
   - Rode `git status` e confira os arquivos modificados para garantir que nenhum segredo (`.env`, `.env.local`, chaves, tokens) ou arquivo temporário/ignorado (`node_modules/`, `dist/`) seja incluído.
2. **Crie o commit automaticamente:**
   - Faça `git add` das alterações relacionadas à tarefa e crie um commit com mensagem clara em português seguindo Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`).
   - Informe o hash e o resumo do commit na resposta final.
3. **Envie para o remoto (`origin`):**
   - Após commitar na branch atual, tente executar `git push origin main` (ou a branch ativa).
   - Se o `push` falhar por certificado TLS, rede ou autenticação, **nunca** desative a verificação SSL (`sslVerify=false`) nem contorne regras de segurança — apenas mantenha o commit local e avise o usuário que falta rodar `git push`.
4. **Exceções:**
   - Não faça commit quando o usuário pedir explicitamente para apenas revisar, testar ou não commitar, nem quando a tarefa deixar o projeto em estado quebrado/incompleto.
