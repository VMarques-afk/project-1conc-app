-- ============================================================================
-- FASE 10 (PASSO 10.1) — TAXONOMIA MULTI-TRILHAS NO CATÁLOGO DE EDITAIS
-- Permite agrupar concursos por família de estudo (Policial, Tribunais/OAB,
-- Fiscal/Bancária, TI, etc.) mantendo 0 KB de peso estático no frontend.
-- ============================================================================

alter table public.catalog_exam_editais
  add column if not exists category_track text not null default 'policial'
  check (
    category_track in (
      'policial',
      'tribunais_juridico',
      'fiscal_bancario',
      'administrativo_previdenciario',
      'enem_vestibular',
      'certificacoes_ti',
      'outros'
    )
  );

create index if not exists idx_catalog_editais_track
  on public.catalog_exam_editais (category_track, status, exam_year desc);
