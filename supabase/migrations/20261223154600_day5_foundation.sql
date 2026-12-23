-- Meterline Day 5 Step 1: Supabase Database Foundation
-- Tables:
--   1. public_reports
--   2. leads
--   3. ai_daily_budget
--   4. ai_budget_reservations
--   5. api_rate_limits
--
-- Atomic RPC Functions (service_role only):
--   1. reserve_ai_budget
--   2. reconcile_ai_budget
--   3. check_and_increment_rate_limit
--
-- Security model:
--   - RLS enabled on every table.
--   - Default-deny direct access for PUBLIC, anon, and authenticated roles.
--   - All reads/writes go strictly through server-side Route Handlers using
--     SUPABASE_SERVICE_ROLE_KEY.
--   - No raw IP addresses are stored; only salted SHA-256 hex hashes.
--   - UTC is used consistently for daily budget accounting and rate-limit windows.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. public_reports
-- Stores privacy-safe, anonymized optimization summaries behind unguessable
-- server-generated slugs. Must NEVER store email, name, IP, raw prompts, or keys.
-- ============================================================================
create table if not exists public.public_reports (
  id uuid primary key default gen_random_uuid(),
  public_slug text not null unique
    check (
      char_length(public_slug) >= 22
      and char_length(public_slug) <= 128
      and public_slug ~ '^[A-Za-z0-9_-]+$'
    ),
  summary_json jsonb not null
    check (jsonb_typeof(summary_json) = 'object'),
  schema_version integer not null default 1
    check (schema_version >= 1),
  created_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz null
    check (expires_at is null or expires_at > created_at),
  revoked_at timestamptz null
);

create index if not exists public_reports_active_expires_idx
  on public.public_reports (expires_at)
  where revoked_at is null;

alter table public.public_reports enable row level security;

revoke all on table public.public_reports from public, anon, authenticated;
grant select, insert, update, delete on table public.public_reports to service_role;

-- ============================================================================
-- 2. leads
-- Stores minimal lead-capture data tied optionally to a sanitized public report.
-- Raw IP addresses are forbidden; ip_hash stores only a salted SHA-256 hex digest.
-- ============================================================================
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  email text not null
    check (
      email = lower(btrim(email))
      and char_length(email) >= 3
      and char_length(email) <= 320
      and position('@' in email) > 1
    ),
  name text null
    check (
      name is null
      or (char_length(btrim(name)) >= 1 and char_length(name) <= 120)
    ),
  company text null
    check (
      company is null
      or (char_length(btrim(company)) >= 1 and char_length(company) <= 160)
    ),
  intent text not null
    check (intent in ('sales', 'notify', 'report_email')),
  monthly_savings_estimate numeric(14, 2) null
    check (monthly_savings_estimate is null or monthly_savings_estimate >= 0),
  report_id uuid null
    references public.public_reports (id) on delete set null,
  ip_hash text null
    check (
      ip_hash is null
      or (char_length(ip_hash) = 64 and ip_hash ~ '^[0-9a-f]+$')
    ),
  consent_given boolean not null default true
    check (consent_given = true),
  consent_timestamp timestamptz not null default timezone('utc', now()),
  email_status text not null default 'pending'
    check (email_status in ('pending', 'sent', 'failed', 'skipped')),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists leads_email_created_idx
  on public.leads (email, created_at desc);

create index if not exists leads_report_id_idx
  on public.leads (report_id)
  where report_id is not null;

create index if not exists leads_dedup_lookup_idx
  on public.leads (
    email,
    intent,
    coalesce(report_id, '00000000-0000-0000-0000-000000000000'::uuid),
    created_at desc
  );

alter table public.leads enable row level security;

revoke all on table public.leads from public, anon, authenticated;
grant select, insert, update, delete on table public.leads to service_role;

-- ============================================================================
-- 3. ai_daily_budget
-- Authoritative UTC daily spend ledger for LLM intake requests.
-- Enforces daily_limit_usd > 0 and strictly < $5.00.
-- ============================================================================
create table if not exists public.ai_daily_budget (
  day_utc date primary key,
  daily_limit_usd numeric(10, 6) not null
    check (daily_limit_usd > 0 and daily_limit_usd < 5.000000),
  reserved_or_spent_usd numeric(12, 6) not null default 0
    check (reserved_or_spent_usd >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.ai_daily_budget enable row level security;

revoke all on table public.ai_daily_budget from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_daily_budget to service_role;

-- ============================================================================
-- 4. ai_budget_reservations
-- Per-request reservation rows enabling idempotent reconciliation.
-- Reservations stay counted ('retained') if provider usage cannot be confirmed.
-- ============================================================================
create table if not exists public.ai_budget_reservations (
  id uuid primary key default gen_random_uuid(),
  day_utc date not null
    references public.ai_daily_budget (day_utc) on delete restrict,
  reserved_usd numeric(12, 6) not null
    check (reserved_usd >= 0 and reserved_usd < 5.000000),
  actual_usd numeric(12, 6) null
    check (actual_usd is null or actual_usd >= 0),
  status text not null default 'reserved'
    check (status in ('reserved', 'reconciled', 'retained')),
  provider_model text null
    check (provider_model is null or char_length(provider_model) <= 120),
  created_at timestamptz not null default timezone('utc', now()),
  reconciled_at timestamptz null
);

create index if not exists ai_budget_reservations_day_status_idx
  on public.ai_budget_reservations (day_utc, status);

alter table public.ai_budget_reservations enable row level security;

revoke all on table public.ai_budget_reservations from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_budget_reservations to service_role;

-- ============================================================================
-- 5. api_rate_limits
-- Shared fixed-window rate-limit counters across all serverless instances.
-- bucket_key should contain a salted hash of the client IP (never a raw IP).
-- ============================================================================
create table if not exists public.api_rate_limits (
  bucket_key text not null
    check (char_length(bucket_key) >= 1 and char_length(bucket_key) <= 200),
  window_start timestamptz not null,
  window_seconds integer not null
    check (window_seconds >= 1 and window_seconds <= 86400),
  request_count integer not null default 0
    check (request_count >= 0),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (bucket_key, window_start, window_seconds)
);

create index if not exists api_rate_limits_updated_at_idx
  on public.api_rate_limits (updated_at);

alter table public.api_rate_limits enable row level security;

revoke all on table public.api_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.api_rate_limits to service_role;

-- ============================================================================
-- RPC 1: reserve_ai_budget
-- Atomically reserves worst-case request cost against the UTC daily ledger.
-- Uses INSERT ... ON CONFLICT DO NOTHING followed by SELECT ... FOR UPDATE so
-- concurrent serverless requests serialize cleanly and cannot overspend.
-- ============================================================================
create or replace function public.reserve_ai_budget(
  p_max_cost_usd numeric,
  p_daily_limit_usd numeric,
  p_day_utc date default (timezone('utc', now()))::date,
  p_provider_model text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_budget public.ai_daily_budget%rowtype;
  v_effective_limit numeric(10, 6);
  v_new_total numeric(12, 6);
  v_reservation_id uuid;
begin
  if p_max_cost_usd is null or p_max_cost_usd < 0 or p_max_cost_usd >= 5.000000 then
    raise exception 'Invalid p_max_cost_usd: must be >= 0 and < 5.00'
      using errcode = '22023';
  end if;

  if p_daily_limit_usd is null or p_daily_limit_usd <= 0 or p_daily_limit_usd >= 5.000000 then
    raise exception 'Invalid p_daily_limit_usd: must be > 0 and strictly < 5.00'
      using errcode = '22023';
  end if;

  if p_day_utc is null then
    raise exception 'Invalid p_day_utc: cannot be null'
      using errcode = '22023';
  end if;

  if p_provider_model is not null and char_length(p_provider_model) > 120 then
    raise exception 'Invalid p_provider_model: exceeds 120 characters'
      using errcode = '22023';
  end if;

  insert into public.ai_daily_budget (day_utc, daily_limit_usd, reserved_or_spent_usd)
  values (p_day_utc, round(p_daily_limit_usd, 6), 0)
  on conflict (day_utc) do nothing;

  select *
    into v_budget
    from public.ai_daily_budget
   where day_utc = p_day_utc
   for update;

  -- Never allow a caller to silently raise an already-enforced lower cap for the day.
  v_effective_limit := least(v_budget.daily_limit_usd, round(p_daily_limit_usd, 6));
  v_new_total := round(v_budget.reserved_or_spent_usd + round(p_max_cost_usd, 6), 6);

  -- Deny whenever recorded spend is already at/above the effective daily limit
  -- (including after an honest reconciliation where actual cost exceeded reservation)
  -- OR when adding this request would exceed the limit.
  if v_budget.reserved_or_spent_usd >= v_effective_limit or v_new_total > v_effective_limit then
    return jsonb_build_object(
      'allowed', false,
      'reservation_id', null,
      'day_utc', p_day_utc,
      'daily_limit_usd', v_effective_limit,
      'reserved_or_spent_usd', v_budget.reserved_or_spent_usd,
      'remaining_usd', greatest(0, v_effective_limit - v_budget.reserved_or_spent_usd),
      'reason', 'Daily AI intake spending limit has been reached.'
    );
  end if;

  update public.ai_daily_budget
     set reserved_or_spent_usd = v_new_total,
         updated_at = timezone('utc', now())
   where day_utc = p_day_utc;

  insert into public.ai_budget_reservations (
    day_utc,
    reserved_usd,
    status,
    provider_model
  )
  values (
    p_day_utc,
    round(p_max_cost_usd, 6),
    'reserved',
    nullif(btrim(p_provider_model), '')
  )
  returning id into v_reservation_id;

  return jsonb_build_object(
    'allowed', true,
    'reservation_id', v_reservation_id,
    'day_utc', p_day_utc,
    'daily_limit_usd', v_effective_limit,
    'reserved_or_spent_usd', v_new_total,
    'remaining_usd', greatest(0, v_effective_limit - v_new_total),
    'reason', null
  );
end;
$$;

revoke all on function public.reserve_ai_budget(numeric, numeric, date, text)
  from public, anon, authenticated;
grant execute on function public.reserve_ai_budget(numeric, numeric, date, text)
  to service_role;

-- ============================================================================
-- RPC 2: reconcile_ai_budget
-- Idempotently reconciles a prior reservation with confirmed actual provider cost.
-- If p_actual_cost_usd is NULL (e.g., timeout or missing usage metadata), the
-- reservation is marked 'retained' and its full reserved_usd remains counted.
-- ============================================================================
create or replace function public.reconcile_ai_budget(
  p_reservation_id uuid,
  p_actual_cost_usd numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_res public.ai_budget_reservations%rowtype;
  v_budget public.ai_daily_budget%rowtype;
  v_delta numeric(12, 6);
  v_new_total numeric(12, 6);
begin
  if p_reservation_id is null then
    raise exception 'Invalid p_reservation_id: cannot be null'
      using errcode = '22023';
  end if;

  if p_actual_cost_usd is not null and p_actual_cost_usd < 0 then
    raise exception 'Invalid p_actual_cost_usd: must be >= 0 or null'
      using errcode = '22023';
  end if;

  select *
    into v_res
    from public.ai_budget_reservations
   where id = p_reservation_id
   for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'status', 'not_found',
      'already_processed', false,
      'reservation_id', p_reservation_id,
      'day_utc', null,
      'daily_limit_usd', null,
      'reserved_or_spent_usd', null,
      'remaining_usd', null
    );
  end if;

  select *
    into v_budget
    from public.ai_daily_budget
   where day_utc = v_res.day_utc
   for update;

  -- Idempotency guard: never double-adjust a reservation that was already processed.
  if v_res.status in ('reconciled', 'retained') then
    return jsonb_build_object(
      'ok', true,
      'status', v_res.status,
      'already_processed', true,
      'reservation_id', v_res.id,
      'day_utc', v_budget.day_utc,
      'daily_limit_usd', v_budget.daily_limit_usd,
      'reserved_or_spent_usd', v_budget.reserved_or_spent_usd,
      'remaining_usd', greatest(0, v_budget.daily_limit_usd - v_budget.reserved_or_spent_usd)
    );
  end if;

  -- Missing/unconfirmed usage metadata: retain full worst-case reservation safely.
  if p_actual_cost_usd is null then
    update public.ai_budget_reservations
       set status = 'retained',
           reconciled_at = timezone('utc', now())
     where id = v_res.id;

    return jsonb_build_object(
      'ok', true,
      'status', 'retained',
      'already_processed', false,
      'reservation_id', v_res.id,
      'day_utc', v_budget.day_utc,
      'daily_limit_usd', v_budget.daily_limit_usd,
      'reserved_or_spent_usd', v_budget.reserved_or_spent_usd,
      'remaining_usd', greatest(0, v_budget.daily_limit_usd - v_budget.reserved_or_spent_usd)
    );
  end if;

  -- Preserve actual provider cost honestly even when it exceeds the original
  -- reservation or the effective daily limit (never clamp actual spend down).
  v_delta := round(p_actual_cost_usd, 6) - v_res.reserved_usd;
  v_new_total := greatest(0, round(v_budget.reserved_or_spent_usd + v_delta, 6));

  update public.ai_daily_budget
     set reserved_or_spent_usd = v_new_total,
         updated_at = timezone('utc', now())
   where day_utc = v_budget.day_utc;

  update public.ai_budget_reservations
     set actual_usd = round(p_actual_cost_usd, 6),
         status = 'reconciled',
         reconciled_at = timezone('utc', now())
   where id = v_res.id;

  return jsonb_build_object(
    'ok', true,
    'status', 'reconciled',
    'already_processed', false,
    'reservation_id', v_res.id,
    'day_utc', v_budget.day_utc,
    'daily_limit_usd', v_budget.daily_limit_usd,
    'reserved_or_spent_usd', v_new_total,
    'remaining_usd', greatest(0, v_budget.daily_limit_usd - v_new_total)
  );
end;
$$;

revoke all on function public.reconcile_ai_budget(uuid, numeric)
  from public, anon, authenticated;
grant execute on function public.reconcile_ai_budget(uuid, numeric)
  to service_role;

-- ============================================================================
-- RPC 3: check_and_increment_rate_limit
-- Atomically checks and increments a UTC fixed-window counter shared across
-- all serverless instances.
-- ============================================================================
create or replace function public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer,
  p_now_utc timestamptz default timezone('utc', now())
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_clean_key text;
  v_window_start timestamptz;
  v_count integer;
  v_retry_after integer;
begin
  v_clean_key := btrim(coalesce(p_bucket_key, ''));
  if char_length(v_clean_key) < 1 or char_length(v_clean_key) > 200 then
    raise exception 'Invalid p_bucket_key: must be between 1 and 200 characters'
      using errcode = '22023';
  end if;

  if p_max_requests is null or p_max_requests < 1 or p_max_requests > 10000 then
    raise exception 'Invalid p_max_requests: must be between 1 and 10000'
      using errcode = '22023';
  end if;

  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid p_window_seconds: must be between 1 and 86400'
      using errcode = '22023';
  end if;

  if p_now_utc is null then
    raise exception 'Invalid p_now_utc: cannot be null'
      using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from p_now_utc) / p_window_seconds) * p_window_seconds
  );
  v_retry_after := greatest(
    1,
    ceil(
      extract(
        epoch from ((v_window_start + make_interval(secs => p_window_seconds)) - p_now_utc)
      )
    )::integer
  );

  insert into public.api_rate_limits (
    bucket_key,
    window_start,
    window_seconds,
    request_count,
    updated_at
  )
  values (
    v_clean_key,
    v_window_start,
    p_window_seconds,
    0,
    p_now_utc
  )
  on conflict (bucket_key, window_start, window_seconds) do nothing;

  select request_count
    into v_count
    from public.api_rate_limits
   where bucket_key = v_clean_key
     and window_start = v_window_start
     and window_seconds = p_window_seconds
   for update;

  if v_count >= p_max_requests then
    return jsonb_build_object(
      'allowed', false,
      'current_count', v_count,
      'remaining', 0,
      'retry_after_seconds', v_retry_after,
      'window_start', v_window_start
    );
  end if;

  v_count := v_count + 1;

  update public.api_rate_limits
     set request_count = v_count,
         updated_at = p_now_utc
   where bucket_key = v_clean_key
     and window_start = v_window_start
     and window_seconds = p_window_seconds;

  return jsonb_build_object(
    'allowed', true,
    'current_count', v_count,
    'remaining', greatest(0, p_max_requests - v_count),
    'retry_after_seconds', 0,
    'window_start', v_window_start
  );
end;
$$;

revoke all on function public.check_and_increment_rate_limit(text, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.check_and_increment_rate_limit(text, integer, integer, timestamptz)
  to service_role;

-- ============================================================================
-- RPC 4: insert_lead_if_not_recent_duplicate
-- Atomically deduplicates and inserts a lead for (email, intent, report_id)
-- within a rolling window (default 24 hours / 86400 seconds).
-- Uses pg_advisory_xact_lock so concurrent requests with or without report_id
-- serialize cleanly inside PostgreSQL and cannot insert duplicate rows.
-- ============================================================================
create or replace function public.insert_lead_if_not_recent_duplicate(
  p_email text,
  p_name text default null,
  p_company text default null,
  p_intent text default 'notify',
  p_monthly_savings_estimate numeric default null,
  p_report_id uuid default null,
  p_ip_hash text default null,
  p_consent_given boolean default false,
  p_dedup_window_seconds integer default 86400,
  p_now_utc timestamptz default timezone('utc', now())
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_clean_email text;
  v_clean_name text;
  v_clean_company text;
  v_clean_ip_hash text;
  v_lock_key text;
  v_since_utc timestamptz;
  v_existing_id uuid;
  v_new_id uuid;
begin
  v_clean_email := lower(btrim(coalesce(p_email, '')));
  if char_length(v_clean_email) < 3 or char_length(v_clean_email) > 320 or position('@' in v_clean_email) <= 1 then
    raise exception 'Invalid p_email: must be a normalized email address'
      using errcode = '22023';
  end if;

  v_clean_name := nullif(btrim(p_name), '');
  if v_clean_name is not null and char_length(v_clean_name) > 120 then
    raise exception 'Invalid p_name: exceeds 120 characters'
      using errcode = '22023';
  end if;

  v_clean_company := nullif(btrim(p_company), '');
  if v_clean_company is not null and char_length(v_clean_company) > 160 then
    raise exception 'Invalid p_company: exceeds 160 characters'
      using errcode = '22023';
  end if;

  if p_intent is null or p_intent not in ('sales', 'notify', 'report_email') then
    raise exception 'Invalid p_intent: must be sales, notify, or report_email'
      using errcode = '22023';
  end if;

  if p_monthly_savings_estimate is not null and p_monthly_savings_estimate < 0 then
    raise exception 'Invalid p_monthly_savings_estimate: must be >= 0 or null'
      using errcode = '22023';
  end if;

  v_clean_ip_hash := nullif(btrim(p_ip_hash), '');
  if v_clean_ip_hash is not null and (char_length(v_clean_ip_hash) <> 64 or v_clean_ip_hash !~ '^[0-9a-f]+$') then
    raise exception 'Invalid p_ip_hash: must be a 64-character lowercase SHA-256 hex digest'
      using errcode = '22023';
  end if;

  if p_consent_given is distinct from true then
    raise exception 'Invalid p_consent_given: explicit consent must be true'
      using errcode = '22023';
  end if;

  if p_dedup_window_seconds is null or p_dedup_window_seconds < 1 or p_dedup_window_seconds > 604800 then
    raise exception 'Invalid p_dedup_window_seconds: must be between 1 and 604800'
      using errcode = '22023';
  end if;

  if p_now_utc is null then
    raise exception 'Invalid p_now_utc: cannot be null'
      using errcode = '22023';
  end if;

  v_lock_key := v_clean_email || '|' || p_intent || '|' || coalesce(p_report_id::text, 'null');
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  v_since_utc := p_now_utc - make_interval(secs => p_dedup_window_seconds);

  select id
    into v_existing_id
    from public.leads
   where email = v_clean_email
     and intent = p_intent
     and report_id is not distinct from p_report_id
     and created_at >= v_since_utc
   order by created_at desc
   limit 1;

  if v_existing_id is not null then
    return jsonb_build_object(
      'inserted', false,
      'duplicate', true,
      'lead_id', v_existing_id
    );
  end if;

  insert into public.leads (
    email,
    name,
    company,
    intent,
    monthly_savings_estimate,
    report_id,
    ip_hash,
    consent_given,
    consent_timestamp,
    email_status,
    created_at
  )
  values (
    v_clean_email,
    v_clean_name,
    v_clean_company,
    p_intent,
    case when p_monthly_savings_estimate is null then null else round(p_monthly_savings_estimate, 2) end,
    p_report_id,
    v_clean_ip_hash,
    true,
    p_now_utc,
    'pending',
    p_now_utc
  )
  returning id into v_new_id;

  return jsonb_build_object(
    'inserted', true,
    'duplicate', false,
    'lead_id', v_new_id
  );
end;
$$;

revoke all on function public.insert_lead_if_not_recent_duplicate(text, text, text, text, numeric, uuid, text, boolean, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.insert_lead_if_not_recent_duplicate(text, text, text, text, numeric, uuid, text, boolean, integer, timestamptz)
  to service_role;
