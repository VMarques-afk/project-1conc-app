-- Prepara o Postgres local para se parecer com o Supabase. Como roda no template1,
-- todo banco criado depois (desenvolvimento e testes) já nasce pronto.
\c template1
\i /supabase_stub.sql
\c postgres
create database one_conc;
