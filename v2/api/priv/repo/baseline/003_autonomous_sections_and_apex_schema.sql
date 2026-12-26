-- ============================================================================
-- FASE 9 (PASSO 9.1) — ARQUITETURA DAS SEÇÕES AUTÔNOMAS & MOTOR DE ÁPICE
-- Particiona o PostgreSQL em cofres especializados (Zero armazenamento de PDFs
-- binários pesados: guarda apenas conteúdo estruturado, hashes SHA-256 e vetores).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SEÇÃO 1A: DNA ESTATÍSTICO E ESTILÍSTICO DAS BANCAS EXAMINADORAS
-- Extraído empiricamente das provas passadas reais para calibrar o Juiz de Ápice
-- ----------------------------------------------------------------------------
create table if not exists public.board_style_profiles (
  board_slug text primary key,             -- Ex.: 'cebraspe', 'fgv', 'fcc', 'vunesp'
  board_display_name text not null,
  question_format text not null check (
    question_format in ('multiple_choice_5', 'multiple_choice_4', 'true_false_penalty')
  ),
  default_penalty_factor numeric(4,2) not null default 0,
  avg_statement_words numeric(6,2) not null default 38.0,
  std_statement_words numeric(6,2) not null default 14.0,
  literal_law_weight numeric(4,2) not null default 0.45,
  jurisprudence_weight numeric(4,2) not null default 0.30,
  scenario_case_weight numeric(4,2) not null default 0.25,
  classic_trap_patterns text[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- SEÇÃO 1B: CATÁLOGO DE EDITAIS (PASSADOS, NOVOS E PREVISTOS)
-- Alimentado pelo Agente Varredor Semanal e pelo Extrator de PDFs
-- ----------------------------------------------------------------------------
create table if not exists public.catalog_exam_editais (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,               -- Ex.: 'pf-agente-2021', 'prf-policial-2026'
  title text not null,
  organ text not null,                     -- Ex.: 'Polícia Federal', 'PRF', 'Receita Federal'
  board text not null,
  exam_year int not null,
  status text not null default 'historico' check (
    status in ('historico', 'aberto', 'previsto', 'em_curadoria', 'rejeitado')
  ),
  source_url text null,
  content_hash text not null unique,       -- SHA-256 idempotente contra duplicação na varredura
  requirements_summary text null,          -- Escolaridade, TAF, etapas e cláusulas de barreira
  blueprint_json jsonb not null,           -- Contrato ExamBlueprint enxuto (~2 KB, pesos = 100%)
  discovered_at timestamptz not null default now()
);

create index if not exists idx_catalog_editais_board_year
  on public.catalog_exam_editais (board, exam_year desc);

-- ----------------------------------------------------------------------------
-- SEÇÃO 2A: ACERVO DE PROVAS REAIS PASSADAS (GROUND TRUTH DA BANCA)
-- Nunca se mistura com questões geradas por IA (proteção contra Model Collapse!)
-- ----------------------------------------------------------------------------
create table if not exists public.past_real_exam_items (
  id uuid primary key default gen_random_uuid(),
  board text not null,                     -- Ex.: 'Cebraspe', 'FGV'
  organ text not null,                     -- Ex.: 'Polícia Federal'
  exam_year int not null,                  -- Ex.: 2018, 2021, 2025
  subject_tag text not null,
  topic_tag text not null,
  question_format text not null check (
    question_format in ('multiple_choice_5', 'multiple_choice_4', 'true_false_penalty')
  ),
  statement text not null,
  options jsonb not null,
  correct_option_ids text[] not null,
  official_commentary text null,
  word_count int not null,
  style_tags text[] not null default '{}', -- Ex.: {'jurisprudencia_stf', 'inversao_excecao'}
  content_hash text not null unique,       -- SHA-256 do enunciado normalizado (idempotência)
  fts_pt tsvector generated always as (
    setweight(to_tsvector('portuguese', coalesce(topic_tag, '')), 'A') ||
    setweight(to_tsvector('portuguese', coalesce(statement, '')), 'B')
  ) stored,
  embedding extensions.vector(768) null,
  created_at timestamptz not null default now()
);

create index if not exists idx_past_real_items_board_subj
  on public.past_real_exam_items (board, subject_tag, exam_year desc);

create index if not exists idx_past_real_items_fts
  on public.past_real_exam_items using gin (fts_pt);

create index if not exists idx_past_real_items_embedding
  on public.past_real_exam_items using hnsw (embedding extensions.vector_cosine_ops);

-- ----------------------------------------------------------------------------
-- SEÇÃO 2B: LABORATÓRIO EVOLUTIVO DE "ÁPICE DE PROVA" (IA vs. PROVA REAL)
-- Registra a nota de fidelidade das questões geradas comparadas ao Ground Truth
-- ----------------------------------------------------------------------------
create table if not exists public.apex_synthetic_benchmarks (
  id uuid primary key default gen_random_uuid(),
  blueprint_id text not null,
  board text not null,
  subject_tag text not null,
  topic_tag text not null,
  question_json jsonb not null,            -- QuestionItem sintetizado avaliado pelo Juiz
  length_z_score numeric(5,3) not null,    -- Desvio Z do tamanho contra a média real da banca
  style_alignment_score numeric(5,2) not null,     -- 0..100 aderência estrutural/linguística
  distractor_quality_score numeric(5,2) not null,  -- 0..100 plausibilidade sem pistas falsas
  legal_precision_score numeric(5,2) not null,     -- 0..100 precisão normativa/técnica
  fidelity_apex_score numeric(5,2) not null,       -- Nota composta final (0..100; >= 88 = ÁPICE!)
  is_golden_apex boolean generated always as (fidelity_apex_score >= 88.0) stored,
  critique_notes text null,
  source_model text null,
  evaluated_at timestamptz not null default now()
);

create index if not exists idx_apex_benchmarks_golden
  on public.apex_synthetic_benchmarks (board, subject_tag, is_golden_apex, fidelity_apex_score desc);

-- ----------------------------------------------------------------------------
-- AUDITORIA DE EXECUÇÕES DO AGENTE COLETOR (VARREDURA SEMANAL + PDF DROP-IN)
-- Mede inclusive quantos megabytes foram economizados ao descartar PDFs brutos!
-- ----------------------------------------------------------------------------
create table if not exists public.autonomous_scout_runs (
  id uuid primary key default gen_random_uuid(),
  run_mode text not null check (run_mode in ('weekly_web_scout', 'pdf_drop_extractor')),
  sources_inspected int not null default 0,
  editais_ingested int not null default 0,
  real_questions_ingested int not null default 0,
  knowledge_chunks_ingested int not null default 0,
  raw_bytes_discarded bigint not null default 0,   -- Peso dos PDFs descartados após extração
  clean_bytes_stored bigint not null default 0,    -- Peso líquido do texto limpo salvo
  run_summary text null,
  executed_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- RPC SECURITY INVOKER: BUSCA FEW-SHOT DE QUESTÕES REAIS PASSADAS DA BANCA
-- Entrega ao Orquestrador AI 2 exemplos reais de provas anteriores do mesmo tema
-- para ancorar o estilo exato da banca antes de gerar novas questões!
-- ----------------------------------------------------------------------------
create or replace function public.fetch_real_exam_few_shot(
  p_board text,
  p_subject_name text,
  p_topic text,
  p_limit int default 2
)
returns table (
  exam_year int,
  organ text,
  statement text,
  correct_option_ids text[],
  word_count int,
  style_tags text[]
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    pri.exam_year,
    pri.organ,
    pri.statement,
    pri.correct_option_ids,
    pri.word_count,
    pri.style_tags
  from public.past_real_exam_items pri
  where pri.board ilike ('%' || p_board || '%')
  order by
    (case when pri.topic_tag ilike ('%' || p_topic || '%') then 0.50 else 0.0 end) +
    (case when pri.subject_tag ilike ('%' || p_subject_name || '%') then 0.30 else 0.0 end) +
    coalesce(ts_rank_cd(pri.fts_pt, websearch_to_tsquery('portuguese', p_topic)), 0.0) desc,
    pri.exam_year desc
  limit greatest(1, least(p_limit, 4));
$$;

-- ============================================================================
-- SEGURANÇA: ROW LEVEL SECURITY (RLS ESTRITO — ZERO ESCRITA ANÔNIMA!)
-- ============================================================================
alter table public.board_style_profiles enable row level security;
alter table public.catalog_exam_editais enable row level security;
alter table public.past_real_exam_items enable row level security;
alter table public.apex_synthetic_benchmarks enable row level security;
alter table public.autonomous_scout_runs enable row level security;

-- Leitura pública somente do conhecimento curado/aprovado para o motor de prova
create policy "Leitura publica de perfis de banca"
  on public.board_style_profiles for select
  using (true);

create policy "Leitura publica de editais aprovados"
  on public.catalog_exam_editais for select
  using (status in ('historico', 'aberto', 'previsto'));

create policy "Leitura publica de questoes reais passadas"
  on public.past_real_exam_items for select
  using (true);

create policy "Leitura publica de benchmarks apice"
  on public.apex_synthetic_benchmarks for select
  using (true);

-- Escrita permitida apenas para sessões autenticadas (ou service_role nos scripts internos)
create policy "Escrita autenticada em perfis de banca"
  on public.board_style_profiles for insert
  to authenticated
  with check (char_length(board_slug) >= 2);

create policy "Atualizacao autenticada em perfis de banca"
  on public.board_style_profiles for update
  to authenticated
  using (char_length(board_slug) >= 2)
  with check (char_length(board_slug) >= 2);

create policy "Escrita autenticada em catalogo de editais"
  on public.catalog_exam_editais for insert
  to authenticated
  with check (char_length(slug) >= 3);

create policy "Escrita autenticada em provas reais passadas"
  on public.past_real_exam_items for insert
  to authenticated
  with check (char_length(statement) >= 15);

create policy "Escrita autenticada em benchmarks apice"
  on public.apex_synthetic_benchmarks for insert
  to authenticated
  with check (fidelity_apex_score >= 0 and fidelity_apex_score <= 100);

create policy "Leitura e escrita autenticada em logs do agente"
  on public.autonomous_scout_runs for all
  to authenticated
  using (true)
  with check (sources_inspected >= 0);
