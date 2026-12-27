-- ============================================================================
-- FASE 16 — PORT DO ESPELHO V2: MEMÓRIA DO TUTOR, PLANO DE ESTUDOS, SRS E RAG
-- 1. public.tutor_messages: histórico persistente por aluno (RLS estrita).
-- 2. public.study_flashcards: repetição espaçada (1, 3, 7, 15, 30 dias).
-- 3. Colunas exam_date e daily_study_minutes em public.student_study_profiles.
-- 4. Correção em public.search_knowledge_hybrid:
--    - Evita greatest(0, null) ocultar trechos ainda sem vetor.
--    - Usa CTE materialized para evitar recálculo por linha.
-- ============================================================================

alter table public.student_study_profiles
  add column if not exists exam_date date null,
  add column if not exists daily_study_minutes int not null default 60
    check (daily_study_minutes >= 15 and daily_study_minutes <= 600);

create table if not exists public.tutor_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('student', 'tutor')),
  content text not null check (char_length(content) >= 1 and char_length(content) <= 4000),
  route_context text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_tutor_messages_user_created
  on public.tutor_messages (user_id, created_at desc);

alter table public.tutor_messages enable row level security;

drop policy if exists "tutor_messages_select_own" on public.tutor_messages;
create policy "tutor_messages_select_own"
  on public.tutor_messages for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "tutor_messages_insert_own" on public.tutor_messages;
create policy "tutor_messages_insert_own"
  on public.tutor_messages for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "tutor_messages_delete_own" on public.tutor_messages;
create policy "tutor_messages_delete_own"
  on public.tutor_messages for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.study_flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  topic text not null,
  front text not null,
  back text not null,
  interval_days int not null default 1 check (interval_days >= 1 and interval_days <= 180),
  reps int not null default 0,
  next_review_at timestamptz not null default now(),
  last_rating text null check (last_rating in ('again', 'good', 'easy')),
  created_at timestamptz not null default now()
);

create index if not exists idx_study_flashcards_user_due
  on public.study_flashcards (user_id, next_review_at asc);

alter table public.study_flashcards enable row level security;

drop policy if exists "study_flashcards_select_own" on public.study_flashcards;
create policy "study_flashcards_select_own"
  on public.study_flashcards for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "study_flashcards_insert_own" on public.study_flashcards;
create policy "study_flashcards_insert_own"
  on public.study_flashcards for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "study_flashcards_update_own" on public.study_flashcards;
create policy "study_flashcards_update_own"
  on public.study_flashcards for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "study_flashcards_delete_own" on public.study_flashcards;
create policy "study_flashcards_delete_own"
  on public.study_flashcards for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Correção RAG: mantém semantic_score como NULL quando não há vetor (evita excluir leis sem embedding)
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
  with q as materialized (
    select
      coalesce(nullif(trim(p_query_text), ''), p_topic, '') as raw_text,
      websearch_to_tsquery('portuguese', coalesce(nullif(trim(p_query_text), ''), p_topic, '')) as tsq
  ),
  scored as materialized (
    select
      kc.id,
      kc.source_reference,
      kc.content_excerpt,
      coalesce(ts_rank_cd(kc.fts_pt, q.tsq, 32), 0.0) as lexical_score,
      case
        when p_query_embedding is not null and kc.embedding is not null
          then greatest(0.0, 1.0 - (kc.embedding <=> p_query_embedding))
        else null
      end as semantic_score,
      case
        when nullif(trim(coalesce(p_topic, '')), '') is not null
             and kc.topic_tag ilike ('%' || trim(p_topic) || '%') then 0.30
        when nullif(trim(coalesce(p_subject_name, '')), '') is not null
             and kc.subject_tag ilike ('%' || trim(p_subject_name) || '%') then 0.15
        else 0.0
      end as taxonomy_bonus
    from public.knowledge_chunks kc
    cross join q
    where kc.is_active = true
  )
  select
    s.id,
    s.source_reference,
    s.content_excerpt,
    (
      case
        when s.semantic_score is null
          then 0.75 * s.lexical_score + s.taxonomy_bonus
        else
          0.45 * s.lexical_score + 0.55 * s.semantic_score + s.taxonomy_bonus
      end
    )::float as hybrid_score
  from scored s
  where (
    s.lexical_score > 0
    or (s.semantic_score is not null and s.semantic_score > 0.45)
    or s.taxonomy_bonus > 0
  )
  order by hybrid_score desc
  limit greatest(1, least(p_match_count, 8));
$$;
