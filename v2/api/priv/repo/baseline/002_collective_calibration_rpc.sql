-- ============================================================================
-- FASE 8D (PASSO 8D.1) — TABELA AGREGADA TRANSACIONAL + RPC SECURITY INVOKER
-- Mantém momentos estatísticos anônimos em O(1) via trigger ACID após cada insert
-- em user_attempt_telemetry, garantindo k-anonimato (total_attempts >= 3) via RLS
-- e ZERO funções SECURITY DEFINER expostas na API pública.
-- ============================================================================

drop function if exists public.get_collective_calibration_stats(text);

create table if not exists public.topic_collective_aggregates (
  blueprint_id text not null,
  subject_id text not null,
  topic text not null,
  total_attempts bigint not null default 0,
  answered_attempts bigint not null default 0,
  correct_attempts bigint not null default 0,
  sum_prior_b double precision not null default 0,
  sum_discrimination_a double precision not null default 0,
  sum_guessing_c double precision not null default 0,
  sum_word_count double precision not null default 0,
  sum_option_switches double precision not null default 0,
  recent_times_seconds double precision[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (blueprint_id, subject_id, topic)
);

alter table public.topic_collective_aggregates enable row level security;

-- K-Anonimato estrito via RLS: só expõe agregados coletivos quando há >= 3 tentativas registradas
create policy "Leitura publica k-anonima de calibracao coletiva"
  on public.topic_collective_aggregates for select
  using (total_attempts >= 3);

-- Trigger interna (não exposta no schema public da API REST) para atualizar agregados atomicamente
create schema if not exists internal_agg;

create or replace function internal_agg.trg_refresh_topic_aggregate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.topic_collective_aggregates (
    blueprint_id,
    subject_id,
    topic,
    total_attempts,
    answered_attempts,
    correct_attempts,
    sum_prior_b,
    sum_discrimination_a,
    sum_guessing_c,
    sum_word_count,
    sum_option_switches,
    recent_times_seconds,
    updated_at
  )
  values (
    new.blueprint_id,
    new.subject_id,
    new.topic,
    1,
    case when new.is_correct is not null then 1 else 0 end,
    case when new.is_correct is true then 1 else 0 end,
    new.difficulty_b::double precision,
    new.discrimination_a::double precision,
    new.guessing_c::double precision,
    new.word_count::double precision,
    new.option_switches::double precision,
    array[new.time_spent_seconds::double precision],
    now()
  )
  on conflict (blueprint_id, subject_id, topic) do update set
    total_attempts = public.topic_collective_aggregates.total_attempts + 1,
    answered_attempts = public.topic_collective_aggregates.answered_attempts +
      (case when excluded.answered_attempts > 0 then 1 else 0 end),
    correct_attempts = public.topic_collective_aggregates.correct_attempts +
      (case when excluded.correct_attempts > 0 then 1 else 0 end),
    sum_prior_b = public.topic_collective_aggregates.sum_prior_b + excluded.sum_prior_b,
    sum_discrimination_a = public.topic_collective_aggregates.sum_discrimination_a + excluded.sum_discrimination_a,
    sum_guessing_c = public.topic_collective_aggregates.sum_guessing_c + excluded.sum_guessing_c,
    sum_word_count = public.topic_collective_aggregates.sum_word_count + excluded.sum_word_count,
    sum_option_switches = public.topic_collective_aggregates.sum_option_switches + excluded.sum_option_switches,
    -- Mantém janela deslizante das últimas 250 amostras de tempo para cálculo exato da mediana P50
    recent_times_seconds = (
      public.topic_collective_aggregates.recent_times_seconds || excluded.recent_times_seconds
    )[greatest(1, coalesce(array_length(public.topic_collective_aggregates.recent_times_seconds, 1), 0) - 248) : 2147483647],
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists trg_after_telemetry_insert_agg on public.user_attempt_telemetry;
create trigger trg_after_telemetry_insert_agg
  after insert on public.user_attempt_telemetry
  for each row
  execute function internal_agg.trg_refresh_topic_aggregate();

-- RPC SECURITY INVOKER limpa: respeita o RLS k-anônimo e calcula a mediana P50 sobre a janela
create or replace function public.get_collective_calibration_stats(
  p_blueprint_id text
)
returns table (
  subject_id text,
  topic text,
  total_attempts bigint,
  answered_attempts bigint,
  empirical_accuracy float,
  mean_prior_b float,
  mean_discrimination_a float,
  mean_guessing_c float,
  median_time_seconds float,
  mean_word_count float,
  avg_option_switches float
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    tca.subject_id,
    tca.topic,
    tca.total_attempts,
    tca.answered_attempts,
    case
      when tca.answered_attempts > 0
        then (tca.correct_attempts::float / tca.answered_attempts::float)
      else 0.5
    end as empirical_accuracy,
    (tca.sum_prior_b / greatest(1, tca.total_attempts))::float as mean_prior_b,
    (tca.sum_discrimination_a / greatest(1, tca.total_attempts))::float as mean_discrimination_a,
    (tca.sum_guessing_c / greatest(1, tca.total_attempts))::float as mean_guessing_c,
    coalesce(
      (
        select percentile_cont(0.5) within group (order by val)::float
        from unnest(tca.recent_times_seconds) as val
      ),
      30.0
    ) as median_time_seconds,
    (tca.sum_word_count / greatest(1, tca.total_attempts))::float as mean_word_count,
    (tca.sum_option_switches / greatest(1, tca.total_attempts))::float as avg_option_switches
  from public.topic_collective_aggregates tca
  where tca.blueprint_id = p_blueprint_id;
$$;
