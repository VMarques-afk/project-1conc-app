-- Prepara o Postgres local para se parecer com o Supabase. Como roda no template1,
-- todo banco criado depois (desenvolvimento e testes) já nasce pronto.
\c template1
\i /supabase_stub.sql
\c postgres
create database one_conc;

-- Aqui o login acontece no Supabase, mas o banco é local: sem isto, a conta não existiria
-- em auth.users e o primeiro acesso falharia. O gatilho é criado assim que a migração
-- cria a tabela de perfis. Só existe neste banco local.
\c one_conc
create function auth.copy_local_user() returns trigger language plpgsql as $$
begin
  insert into auth.users (id, email) values (new.user_id, new.email) on conflict do nothing;
  return new;
end $$;

create function auth.watch_profiles() returns event_trigger language plpgsql as $$
begin
  if to_regclass('public.student_study_profiles') is not null then
    create or replace trigger copy_local_user before insert on public.student_study_profiles
      for each row execute function auth.copy_local_user();
  end if;
end $$;

create event trigger watch_profiles on ddl_command_end when tag in ('CREATE TABLE')
  execute function auth.watch_profiles();
