-- ============================================================================
-- FASE 7 (PASSO 7.1) — SCHEMA POSTGRESQL / SUPABASE
-- Plataforma Autônoma Adaptativa (1Conc): Acervo Jurídico RAG + Telemetria TRI
-- ============================================================================

-- 1. Extensões para UUID e Busca Semântica Vetorial (Gemini text-embedding-004 = 768 dims)
create extension if not exists "pgcrypto";
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- ============================================================================
-- TABELA 1: ACERVO JURÍDICO E TÉCNICO INDEXADO (ZERO MEMÓRIA NO FRONTEND)
-- Armazena artigos de lei seca, súmulas STF/STJ e documentação técnica fatiados
-- ============================================================================
create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  board_filter text null,                  -- Ex.: 'Cebraspe', 'FGV', ou NULL para lei seca universal
  subject_tag text not null,               -- Ex.: 'Direito Penal e Processual Penal', 'TI e Redes'
  topic_tag text not null,                 -- Ex.: 'Inquérito Policial e Provas no Processo Penal'
  source_reference text not null,          -- Ex.: 'CPP - Art. 158-A (Cadeia de Custódia - Lei 13.964/2019)'
  content_excerpt text not null,           -- Texto fiel do artigo, inciso, súmula ou conceito técnico
  keywords text[] not null default '{}',
  fts_pt tsvector generated always as (
    setweight(to_tsvector('portuguese', coalesce(source_reference, '')), 'A') ||
    setweight(to_tsvector('portuguese', coalesce(topic_tag, '')), 'B') ||
    setweight(to_tsvector('portuguese', coalesce(content_excerpt, '')), 'C')
  ) stored,
  embedding extensions.vector(768) null,              -- Vetor semântico opcional (768 dimensões)
  created_at timestamptz not null default now()
);

create index if not exists idx_knowledge_chunks_fts
  on public.knowledge_chunks using gin (fts_pt);

create index if not exists idx_knowledge_chunks_subject_topic
  on public.knowledge_chunks (subject_tag, topic_tag);

create index if not exists idx_knowledge_chunks_embedding
  on public.knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops);

-- ============================================================================
-- RPC DE BUSCA HÍBRIDA (LÉXICA PORTUGUÊS + SEMÂNTICA VETORIAL)
-- Combina precisão literal de número de artigo/lei (ts_rank_cd) com similaridade
-- conceitual (1 - distância de cosseno), retornando apenas os Top-K trechos enxutos.
-- ============================================================================
create or replace function public.search_knowledge_hybrid(
  p_subject_name text,
  p_topic text,
  p_query_text text,
  p_query_embedding extensions.vector(768) default null,
  p_match_count int default 4
)
returns table (
  id uuid,
  source_reference text,
  content_excerpt text,
  hybrid_score float
)
language sql
stable
set search_path = public, extensions
as $$
  with scored as (
    select
      kc.id,
      kc.source_reference,
      kc.content_excerpt,
      -- Pontuação léxica em Português (captura literalidade ex.: "Art. 144", "Súmula 14", "TLS 1.3")
      coalesce(
        ts_rank_cd(kc.fts_pt, websearch_to_tsquery('portuguese', coalesce(nullif(p_query_text, ''), p_topic))),
        0.0
      ) as lexical_score,
      -- Pontuação vetorial semântica quando o embedding da consulta é enviado
      case
        when p_query_embedding is not null and kc.embedding is not null
          then greatest(0.0, 1.0 - (kc.embedding <=> p_query_embedding))
        else 0.0
      end as semantic_score,
      -- Bônus estrutural quando bate com a disciplina/tópico do edital ativo
      case
        when kc.topic_tag ilike ('%' || p_topic || '%') then 0.35
        when kc.subject_tag ilike ('%' || p_subject_name || '%') then 0.20
        else 0.0
      end as taxonomy_bonus
    from public.knowledge_chunks kc
  )
  select
    s.id,
    s.source_reference,
    s.content_excerpt,
    (0.45 * s.lexical_score + 0.55 * s.semantic_score + s.taxonomy_bonus)::float as hybrid_score
  from scored s
  where (s.lexical_score > 0 or s.semantic_score > 0.45 or s.taxonomy_bonus > 0)
  order by hybrid_score desc
  limit greatest(1, least(p_match_count, 8));
$$;

-- ============================================================================
-- TABELA 2: EDITAIS / CONCURSOS CUSTOMIZADOS SINCRONIZADOS
-- ============================================================================
create table if not exists public.user_blueprints (
  id text not null,
  user_id uuid not null default auth.uid(),
  title text not null,
  board text not null,
  question_format text not null check (
    question_format in ('multiple_choice_5', 'multiple_choice_4', 'true_false_penalty')
  ),
  penalty_factor numeric(4,2) not null default 0,
  scoring_scale jsonb not null,
  has_essay boolean not null default false,
  essay_rubric jsonb null,
  subjects jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ============================================================================
-- TABELA 3: SÉRIE HISTÓRICA LONGITUDINAL DE TELEMETRIA COGNITIVA (ENTRADA DO S_k)
-- ============================================================================
create table if not exists public.user_attempt_telemetry (
  attempt_uid uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  client_sync_key text not null,           -- Chave idempotente (questionId + timestamp) contra duplicação
  question_id text not null,
  blueprint_id text not null,
  subject_id text not null,
  topic text not null,
  keywords text[] not null default '{}',
  difficulty_b numeric(5,3) not null,
  discrimination_a numeric(5,3) not null,
  guessing_c numeric(4,2) not null,
  word_count int not null,
  time_spent_seconds numeric(7,2) not null,
  option_switches int not null default 0,
  selected_option_ids text[] not null default '{}',
  is_correct boolean null,                 -- NULL = deixada estrategicamente em branco (ex.: Cebraspe PF)
  attempted_at_ms bigint not null,
  created_at timestamptz not null default now(),
  unique (user_id, client_sync_key)
);

create index if not exists idx_telemetry_user_blueprint
  on public.user_attempt_telemetry (user_id, blueprint_id, attempted_at_ms desc);

-- ============================================================================
-- VIEW DE INTELIGÊNCIA COLETIVA ANÔNIMA (CALIBRAÇÃO EMPÍRICA DA TRI ENTRE ALUNOS)
-- Permite recalibrar dificuldade real (b_i) e tempo mediano sem expor usuários
-- ============================================================================
create or replace view public.collective_topic_calibration as
select
  blueprint_id,
  subject_id,
  topic,
  count(*) as total_attempts,
  round(avg(case when is_correct is true then 1.0 when is_correct is false then 0.0 else null end)::numeric, 4) as empirical_accuracy,
  round(percentile_cont(0.5) within group (order by time_spent_seconds)::numeric, 2) as median_time_seconds,
  round(avg(option_switches)::numeric, 2) as avg_hesitation_switches
from public.user_attempt_telemetry
group by blueprint_id, subject_id, topic
having count(*) >= 5;

-- ============================================================================
-- SEGURANÇA: ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.knowledge_chunks enable row level security;
alter table public.user_blueprints enable row level security;
alter table public.user_attempt_telemetry enable row level security;

-- Acervo jurídico/técnico: leitura pública autenticada ou anônima para o RAG
drop policy if exists "Leitura publica do acervo RAG" on public.knowledge_chunks;
create policy "Leitura publica do acervo RAG"
  on public.knowledge_chunks for select
  using (true);

-- Inserção controlada no acervo (restrita a usuários autenticados, nunca anônimos)
drop policy if exists "Insercao autenticada no acervo RAG" on public.knowledge_chunks;
create policy "Insercao autenticada no acervo RAG"
  on public.knowledge_chunks for insert
  to authenticated
  with check (char_length(content_excerpt) >= 15);

-- Isolamento estrito por candidato nos editais e na telemetria
drop policy if exists "Isolamento de blueprints por usuario" on public.user_blueprints;
create policy "Isolamento de blueprints por usuario"
  on public.user_blueprints for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Isolamento de telemetria por usuario" on public.user_attempt_telemetry;
create policy "Isolamento de telemetria por usuario"
  on public.user_attempt_telemetry for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
