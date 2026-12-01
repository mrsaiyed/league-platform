-- 0049: knowing whether an email arrived (step 2.137, N-10, T7 §2 `email.status` and §6,
-- T-139, T-863 to T-866).
--
--   public.email_deliveries: one row for every email a job hands to the email service,
--     in the job's league (T-863). Its job's id is unique in the league, so a job run twice
--     records one delivery (a retry that sent a second email moves the row to the newest
--     one). It holds the email service's id for the message, never the address itself:
--     only its key (the address trimmed, A to Z lower-cased, SHA-256 in hex, T-864), so a
--     bounce can block the address without this table keeping it. Its status starts
--     `sent` and moves when the email service calls back (`delivered`, `bounced`,
--     `complained`); `blocked` means it was never handed over because the address is
--     blocked. A bounce or a complaint is never overwritten by a later `delivered`.
--   email_status.blocked_addresses: the addresses not to email (N-10, T7 §6's
--     email_suppressions): one row per key, with why (`bounced` or `complained`) and
--     when. A platform table, not a league's: an address that bounced bounces for every
--     league. The app reaches it only through three owner-run functions, never the table:
--     public.email_address_blocked(key) answers whether it is blocked,
--     public.block_email_address(key, reason) blocks it (a second block keeps the first
--     reason and time), and public.unblock_email_address(key) lifts it once its owner has
--     fixed or re-confirmed it.
--
-- league_rows and purge_deleted_league are 0046's with email_deliveries added. Nothing is
-- dropped (T-183).

create table public.email_deliveries (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  -- The queue's job that sent it (jobs are removed once done, so no foreign key).
  job_id uuid not null,
  kind text not null,
  -- The invitation an invitation email was for (kept after the invitation is gone).
  invitation_id uuid,
  address_key text not null,
  service_message_id text,
  status text not null default 'sent',
  status_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_deliveries_league_id_key unique (league_id, id),
  constraint email_deliveries_one_per_job unique (league_id, job_id),
  constraint email_deliveries_kind check (kind in ('invitation')),
  constraint email_deliveries_invitation_when check ((kind = 'invitation') = (invitation_id is not null)),
  constraint email_deliveries_address_key_form check (address_key ~ '^[0-9a-f]{64}$'),
  constraint email_deliveries_service_message_id_length check (
    service_message_id is null or length(service_message_id) between 1 and 200
  ),
  constraint email_deliveries_status check (
    status in ('sent', 'delivered', 'bounced', 'complained', 'blocked')
  ),
  constraint email_deliveries_handed_over check (
    (status = 'blocked') = (service_message_id is null)
  ),
  constraint email_deliveries_version_positive check (version > 0)
);

create index email_deliveries_by_invitation on public.email_deliveries (league_id, invitation_id);
create index email_deliveries_by_message on public.email_deliveries (league_id, service_message_id);

comment on table public.email_deliveries is
  'A delivery row for every email a job sent, in its league (N-10, step 2.137): its job, its invitation, its address''s key (never the address), the email service''s id and what became of it.';

create trigger email_deliveries_on_update before update on public.email_deliveries
  for each row execute function public.on_row_update('job_id', 'kind', 'invitation_id');

grant select, insert, update on public.email_deliveries to app_user;
alter table public.email_deliveries enable row level security;
alter table public.email_deliveries force row level security;
create policy email_deliveries_league_fence on public.email_deliveries
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

create schema email_status;
revoke all on schema email_status from public;

comment on schema email_status is
  'Addresses not to email (N-10, step 2.137). The app reaches it only through public.email_address_blocked, block_email_address and unblock_email_address.';

create table email_status.blocked_addresses (
  address_key text primary key,
  reason text not null,
  blocked_at timestamptz not null default now(),
  constraint blocked_addresses_key_form check (address_key ~ '^[0-9a-f]{64}$'),
  constraint blocked_addresses_reason check (reason in ('bounced', 'complained'))
);

comment on table email_status.blocked_addresses is
  'An address that hard-bounced or complained, by its key only: not emailed again until its owner fixes it (N-10, T7 §6).';

create function public.email_address_blocked(wanted text) returns boolean
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from email_status.blocked_addresses where address_key = wanted)
$$;

create function public.block_email_address(wanted text, why text) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if wanted is null or wanted !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'invalid_parameter_value', message = 'not an address key';
  end if;
  if why is null or why not in ('bounced', 'complained') then
    raise exception using errcode = 'invalid_parameter_value', message = 'not a reason';
  end if;
  insert into email_status.blocked_addresses (address_key, reason)
  values (wanted, why)
  on conflict (address_key) do nothing;
end
$$;

create function public.unblock_email_address(wanted text) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  removed integer;
begin
  delete from email_status.blocked_addresses where address_key = wanted;
  get diagnostics removed = row_count;
  return removed > 0;
end
$$;

revoke all on function public.email_address_blocked(text) from public;
revoke all on function public.block_email_address(text, text) from public;
revoke all on function public.unblock_email_address(text) from public;
grant execute on function public.email_address_blocked(text) to app_user;
grant execute on function public.block_email_address(text, text) to app_user;
grant execute on function public.unblock_email_address(text) to app_user;

comment on function public.email_address_blocked(text) is
  'Whether an address key is blocked (N-10, step 2.137).';
comment on function public.block_email_address(text, text) is
  'Blocks an address key for a hard bounce or a complaint; a second block keeps the first (N-10, step 2.137).';
comment on function public.unblock_email_address(text) is
  'Lifts the block on an address key once its owner fixed or re-confirmed it; whether one was there (N-10, step 2.137).';

-- 0046's league_rows, with email_deliveries in its list ----------------------------------------

create or replace function public.league_rows(wanted uuid)
returns table (table_name text, row_count bigint)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
begin
  perform public.require_view_of_every_league();
  return query
            select 'public.activity_log', count(*) from public.activity_log where league_id = wanted
  union all select 'public.command_receipts', count(*) from public.command_receipts where league_id = wanted
  union all select 'public.courts', count(*) from public.courts where league_id = wanted
  union all select 'public.divisions', count(*) from public.divisions where league_id = wanted
  union all select 'public.email_deliveries', count(*) from public.email_deliveries where league_id = wanted
  union all select 'public.exports', count(*) from public.exports where league_id = wanted
  union all select 'public.game_assignments', count(*) from public.game_assignments where league_id = wanted
  union all select 'public.game_corrections', count(*) from public.game_corrections where league_id = wanted
  union all select 'public.game_events', count(*) from public.game_events where league_id = wanted
  union all select 'public.game_states', count(*) from public.game_states where league_id = wanted
  union all select 'public.games', count(*) from public.games where league_id = wanted
  union all select 'public.imports', count(*) from public.imports where league_id = wanted
  union all select 'public.invitations', count(*) from public.invitations where league_id = wanted
  union all select 'public.jobs', count(*) from public.jobs where league_id = wanted
  union all select 'public.league_features', count(*) from public.league_features where league_id = wanted
  union all select 'public.league_slug_history', count(*) from public.league_slug_history where league_id = wanted
  union all select 'public.logos', count(*) from public.logos where league_id = wanted
  union all select 'public.people', count(*) from public.people where league_id = wanted
  union all select 'public.player_game_stats', count(*) from public.player_game_stats where league_id = wanted
  union all select 'public.programs', count(*) from public.programs where league_id = wanted
  union all select 'public.role_grants', count(*) from public.role_grants where league_id = wanted
  union all select 'public.roster_entries', count(*) from public.roster_entries where league_id = wanted
  union all select 'public.rounds', count(*) from public.rounds where league_id = wanted
  union all select 'public.schedule_drafts', count(*) from public.schedule_drafts where league_id = wanted
  union all select 'public.schedule_revisions', count(*) from public.schedule_revisions where league_id = wanted
  union all select 'public.scoring_sessions', count(*) from public.scoring_sessions where league_id = wanted
  union all select 'public.season_player_totals', count(*) from public.season_player_totals where league_id = wanted
  union all select 'public.seasons', count(*) from public.seasons where league_id = wanted
  union all select 'public.setting_values', count(*) from public.setting_values where league_id = wanted
  union all select 'public.site_releases', count(*) from public.site_releases where league_id = wanted
  union all select 'public.sites', count(*) from public.sites where league_id = wanted
  union all select 'public.stages', count(*) from public.stages where league_id = wanted
  union all select 'public.standings_adjustments', count(*) from public.standings_adjustments where league_id = wanted
  union all select 'public.standings_coin_flips', count(*) from public.standings_coin_flips where league_id = wanted
  union all select 'public.standings_rows', count(*) from public.standings_rows where league_id = wanted
  union all select 'public.support_access_log', count(*) from public.support_access_log where league_id = wanted
  union all select 'public.teams', count(*) from public.teams where league_id = wanted
  union all select 'public.venues', count(*) from public.venues where league_id = wanted;
end
$$;

revoke all on function public.league_rows(uuid) from public;

comment on function public.league_rows(uuid) is
  'How many rows each table with a league_id column holds for one league (step 2.150; sites and site_releases since 0020, standings_coin_flips since 0025, exports since 0036, logos since 0046, email_deliveries since 0049): a written list of the tables, which a test checks against the catalog. Table owner only.';

-- 0046's purge_deleted_league, with the league's email deliveries removed ------------------------

create or replace function public.purge_deleted_league(cutoff timestamptz)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  league uuid := public.current_league_id();
  found_league record;
  upto timestamptz;
begin
  if league is null or cutoff is null then
    return false;
  end if;
  -- Never sooner than 30 days by the database's own clock, whatever the cutoff says.
  upto := least(cutoff, now() - interval '30 days');
  -- Locked first: a restore waits for this transaction, and one that committed first
  -- is seen here and the league is left alone.
  -- Only the columns the log entry needs: never a whole row (R-28).
  select l.id, l.slug, l.name, l.owner_account_id, l.deleted_by_account_id, l.deleted_at
  into found_league from public.leagues l
  where l.id = league and l.deleted_at is not null and l.deleted_at <= upto
  for update;
  if not found then
    return false;
  end if;

  insert into platform.activity_log
    (action, removed_league_id, league_slug, league_name, actor_account_id, details)
  values (
    'leagues.purge_deleted', found_league.id, found_league.slug, found_league.name, null,
    jsonb_build_object(
      'ownerAccountId', found_league.owner_account_id,
      'deletedByAccountId', found_league.deleted_by_account_id,
      'deletedAt', found_league.deleted_at
    )
  );

  -- History first, by the one way it is ever removed (T-220): it checks the 30 days
  -- itself, so this cannot remove history any sooner.
  perform public.purge_league_history(league);

  -- Then everything else, the rows that point at others first: the order follows every
  -- foreign key into the league's tables as the catalogue lists them (fix round 2), so a
  -- grant or an invitation scoped to a team or a program goes before its team and its
  -- program, and a deleted league that has a coach's or captain's grant is erased too.
  -- The league column is named on every line: a purge never reaches another league.
  delete from public.email_deliveries where league_id = league;
  delete from public.exports where league_id = league;
  -- 0046: a team's logo points at its team, so it goes before the teams.
  delete from public.logos where league_id = league;
  delete from public.jobs where league_id = league;
  delete from public.imports where league_id = league;
  delete from public.invitations where league_id = league;
  delete from public.role_grants where league_id = league;
  delete from public.standings_coin_flips where league_id = league;
  delete from public.standings_rows where league_id = league;
  delete from public.standings_adjustments where league_id = league;
  delete from public.season_player_totals where league_id = league;
  delete from public.player_game_stats where league_id = league;
  delete from public.game_states where league_id = league;
  delete from public.scoring_sessions where league_id = league;
  delete from public.game_assignments where league_id = league;
  delete from public.roster_entries where league_id = league;
  delete from public.games where league_id = league;
  delete from public.rounds where league_id = league;
  delete from public.stages where league_id = league;
  delete from public.courts where league_id = league;
  delete from public.teams where league_id = league;
  delete from public.people where league_id = league;
  delete from public.divisions where league_id = league;
  delete from public.venues where league_id = league;
  delete from public.setting_values where league_id = league;
  delete from public.league_features where league_id = league;
  delete from public.league_slug_history where league_id = league;
  update public.seasons set is_current = false where league_id = league and is_current;
  delete from public.seasons where league_id = league;
  delete from public.programs where league_id = league;
  delete from public.leagues where id = league;
  return true;
end
$$;

revoke all on function public.purge_deleted_league(timestamptz) from public;
grant execute on function public.purge_deleted_league(timestamptz) to app_user;

comment on function public.purge_deleted_league(timestamptz) is
  'Erases the transaction''s league once its owner deleted it more than 30 days ago and at or before the cutoff: history through purge_league_history, then every row it holds and the league; accounts stay (step 2.133, O-10, T-220).';
