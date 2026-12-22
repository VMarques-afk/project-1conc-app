-- ============================================================================
-- FASE 11 (PASSO 11.1) — LEGISLAÇÃO VIVA DIÁRIA & ALERTAS PÓS-ESTUDO
-- 1. Adiciona controle estrito de vigência (is_active) em knowledge_chunks e
--    blinda search_knowledge_hybrid para JAMAIS retornar artigos revogados.
-- 2. Cria legislative_daily_alerts com published_at_ms para cruzar contra
--    AttemptTelemetry.timestamp e notificar o aluno quando uma lei que ele
--    JÁ ESTUDOU sofrer alteração posterior!
-- ============================================================================

alter table public.knowledge_chunks
  add column if not exists is_active boolean not null default true,
  add column if not exists norm_code text null,
  add column if not exists effective_date date not null default current_date,
  add column if not exists superseded_by_norm text null,
  add column if not exists last_verified_at timestamptz not null default now();

create index if not exists idx_knowledge_chunks_active
  on public.knowledge_chunks (is_active, subject_tag, topic_tag);

-- Blindagem na RPC de Busca Híbrida: filtra estritamente kc.is_active = true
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
      coalesce(
        ts_rank_cd(kc.fts_pt, websearch_to_tsquery('portuguese', coalesce(nullif(p_query_text, ''), p_topic))),
        0.0
      ) as lexical_score,
      case
        when p_query_embedding is not null and kc.embedding is not null
          then greatest(0.0, 1.0 - (kc.embedding <=> p_query_embedding))
        else 0.0
      end as semantic_score,
      case
        when kc.topic_tag ilike ('%' || p_topic || '%') then 0.35
        when kc.subject_tag ilike ('%' || p_subject_name || '%') then 0.20
        else 0.0
      end as taxonomy_bonus
    from public.knowledge_chunks kc
    where kc.is_active = true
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
-- TABELA DE ALERTAS LEGISLATIVOS DIÁRIOS (SENADO / CÂMARA -> IMPACTO NO ALUNO)
-- ============================================================================
create table if not exists public.legislative_daily_alerts (
  id uuid primary key default gen_random_uuid(),
  norm_identifier text not null unique,    -- Ex.: 'LEI-15340-2026' (idempotência diária)
  norm_title text not null,                -- Ex.: 'Lei nº 15.340, de 20/12/2026'
  official_url text null,                  -- Link oficial normas.leg.br / Senado / Câmara
  affected_subject_tags text[] not null default '{}',
  affected_topics text[] not null default '{}',
  affected_keywords text[] not null default '{}',
  change_summary_ptbr text not null,       -- Resumo objetivo da mudança p/ concurseiro
  previous_rule_summary text null,         -- Como o aluno havia estudado antes
  new_rule_summary text not null,          -- Nova regra vigente a memorizar agora
  published_at_ms bigint not null,         -- Epoch ms para comparar: published_at_ms > attempt.timestamp!
  created_at timestamptz not null default now()
);

create index if not exists idx_legislative_alerts_published
  on public.legislative_daily_alerts (published_at_ms desc);

create index if not exists idx_legislative_alerts_subjects
  on public.legislative_daily_alerts using gin (affected_subject_tags);

alter table public.legislative_daily_alerts enable row level security;

create policy "Leitura publica de alertas legislativos"
  on public.legislative_daily_alerts for select
  using (true);

create policy "Insercao autenticada de alertas legislativos"
  on public.legislative_daily_alerts for insert
  to authenticated
  with check (char_length(norm_identifier) >= 4);

create policy "Atualizacao autenticada de vigencia em knowledge_chunks"
  on public.knowledge_chunks for update
  to authenticated
  using (char_length(content_excerpt) >= 15)
  with check (char_length(content_excerpt) >= 15);
