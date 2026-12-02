-- 0051: the security log, and our staff suspending a league and taking back a short
-- name (step 2.136 part 1; T4 "security log", T-86, T-77, U-9, P2 "we can take back a
-- name"; T-910, T-911, S-269, S-270).
--
-- 1. `platform.security_log`: what touched the platform's safety, kept a year (T-86).
--    Today it holds our staff's actions on a league (suspending it, lifting a
--    suspension, taking back its short name); part 2 of the step adds sign-ins, failed
--    attempts, role changes, exports, deletions and staff visits, each a kind of its
--    own added to the check below. Ids, a fixed word, a time and, for a staff action,
--    the reason our staff gave: no copies of personal details (T-220). The league and
--    the account are plain ids, no link: an entry outlives the league and the account
--    it names. In the platform schema, which app_user cannot use (0017).
-- 2. Kept a year: a row's time is the moment it is written (a trigger sets it), no row
--    is ever changed, and a row may be deleted only once it is more than a year old.
--    `platform.forget_old_security_log()` deletes those, and only those; nothing runs
--    it on a timer yet (part 2 of the step or the retention job of T-86).
--
-- Runs as the tables' owner only: EXECUTE revoked from everyone, the table revoked
-- from everyone, row-level security on and forced, as platform.activity_log (0017).
--
-- Safe to run twice: the table and indexes are made only if missing; functions and
-- triggers are replaced. Nothing is dropped or renamed (T-183).

create table if not exists platform.security_log (
  id uuid primary key default public.uuid_v7(),
  kind text not null,
  -- Who did it: an account id, no link (an entry outlives the account). Null only for
  -- an entry with nobody signed in (part 2: a failed sign-in).
  actor_account_id uuid,
  -- The league it is about, if any: a plain id, no link (named as platform.activity_log's
  -- removed_league_id is, not league_id: no league's fence or purge reaches this table).
  about_league_id uuid,
  -- Why, in our staff's words: required for every staff action (S-270, T-77).
  reason text,
  details jsonb not null default '{}',
  at timestamptz not null default now(),
  constraint security_log_kind check (
    kind in ('league.suspended', 'league.suspension_lifted', 'league.short_name_taken_back')
  ),
  constraint security_log_reason_length check (
    reason is null or length(btrim(reason)) between 1 and 1000
  ),
  constraint security_log_staff_action_has_reason_and_league check (
    kind not like 'league.%'
    or (reason is not null and about_league_id is not null and actor_account_id is not null)
  ),
  constraint security_log_details_object check (jsonb_typeof(details) = 'object')
);

create index if not exists security_log_at on platform.security_log (at);
create index if not exists security_log_league on platform.security_log (about_league_id, at desc);

comment on table platform.security_log is
  'Sign-ins, failures, role changes, exports, deletions and our staff''s actions (T4, step 2.136), kept a year (T-86): rows are never changed and leave only once a year old. Ids, fixed words and a staff reason only (T-220).';

revoke all on table platform.security_log from public;

alter table platform.security_log enable row level security;
alter table platform.security_log force row level security;

-- A row is dated when it is written, never earlier or later.
create or replace function platform.security_log_dated_now() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  new.at := now();
  return new;
end
$$;

create or replace trigger security_log_dated_now
  before insert on platform.security_log
  for each row execute function platform.security_log_dated_now();

-- Never changed; deleted only once more than a year old.
create or replace function platform.security_log_kept_a_year() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' and old.at < now() - interval '1 year' then
    return old;
  end if;
  raise exception 'security_log is kept a year: a row is never changed and leaves only once a year old'
    using errcode = 'restrict_violation';
end
$$;

create or replace trigger security_log_kept_a_year
  before update or delete on platform.security_log
  for each row execute function platform.security_log_kept_a_year();

-- The retention: removes the rows older than a year, and says how many.
create or replace function platform.forget_old_security_log() returns bigint
language sql
set search_path = pg_catalog, pg_temp
as $$
  with gone as (
    delete from platform.security_log where at < now() - interval '1 year' returning 1
  )
  select count(*) from gone;
$$;

revoke all on function platform.security_log_dated_now() from public;
revoke all on function platform.security_log_kept_a_year() from public;
revoke all on function platform.forget_old_security_log() from public;

-- Supabase's API roles get nothing here either (T-64), where they exist: their default
-- privileges would otherwise reach a table made after 0017's revoke.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema platform from anon;
    revoke all on schema platform from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on all tables in schema platform from authenticated;
    revoke all on schema platform from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on all tables in schema platform from service_role;
    revoke all on schema platform from service_role;
  end if;
end
$$;
