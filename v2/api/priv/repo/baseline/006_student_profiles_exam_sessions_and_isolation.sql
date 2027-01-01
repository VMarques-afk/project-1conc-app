-- ============================================================================
-- FASE 15 (PASSO 15.1) — ISOLAMENTO MULTI-ALUNO, PERFIL DE MATÉRIAS E
-- AUDITORIA DE PROVAS (ORIENTATIVAS vs. AVALIATIVAS REAIS + PUNIÇÕES)
-- Garante que cada aluno acesse EXCLUSIVAMENTE seus próprios dados e estudos
-- via Row Level Security (RLS) estrito em auth.uid().
-- ============================================================================

create table if not exists public.student_study_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  area text not null check (area in ('direito', 'policial', 'ti')),
  target_concurso text not null,
  board text not null,
  level text not null check (level in ('iniciante', 'intermediario', 'avancado')),
  selected_subjects text[] not null default '{}',
  onboarding_completed boolean not null default false,
  diagnostic_completed boolean not null default false,
  streak_days int not null default 1,
  integrity_score int not null default 100 check (integrity_score >= 0 and integrity_score <= 100),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.student_exam_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exam_id text not null,
  exam_title text not null,
  exam_kind text not null check (exam_kind in ('diagnostico', 'orientativa', 'avaliativa_real')),
  area text not null check (area in ('direito', 'policial', 'ti')),
  board text not null,
  status text not null check (status in ('completed', 'abandoned')),
  total_questions int not null default 0,
  answered_count int not null default 0,
  correct_count int not null default 0,
  score_percent numeric(5,2) not null default 0,
  penalty_points int not null default 0,
  elapsed_seconds int not null default 0,
  reason text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_student_exam_sessions_user_area
  on public.student_exam_sessions (user_id, area, created_at desc);

create index if not exists idx_student_exam_sessions_status
  on public.student_exam_sessions (user_id, status);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS ESTRITO POR ALUNO)
-- ============================================================================
alter table public.student_study_profiles enable row level security;
alter table public.student_exam_sessions enable row level security;

drop policy if exists "Isolamento estrito do perfil do aluno" on public.student_study_profiles;
create policy "Isolamento estrito do perfil do aluno"
  on public.student_study_profiles for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Isolamento estrito de sessoes de prova do aluno" on public.student_exam_sessions;
create policy "Isolamento estrito de sessoes de prova do aluno"
  on public.student_exam_sessions for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
