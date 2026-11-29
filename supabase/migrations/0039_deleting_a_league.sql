-- 0039: deleting a league that has been used (step 2.133 part 1, O-10, T-52, T-220,
-- T-613 to T-620).
--
-- The owner deletes the league (core's leagues.delete): the league row gets
-- `deleted_at` (the database's own clock) and `deleted_by_account_id`, through app_user's
-- ordinary update of its own league. From that moment every read that finds a league by
-- its short name or id treats it as in the bin (find_league_by_slug's in_bin, and every
-- store's `deleted_at is null`), so its pages, the API and its commands answer "not
-- found" (T-613). Nothing else is changed then, so it can be put back as it was.
--
-- 1. `deleted_by_account_id`: who deleted it, only while it is deleted.
-- 2. The platform log's fixed list of actions grows by the two this adds:
--    `leagues.restore_deleted` (our staff put a deleted league back) and
--    `leagues.purge_deleted` (the nightly timer erased it), each written in the same
--    transaction as what it records. The purge is done by nobody (T-226), so the
--    entry's staff member may be empty for that one action only (T-614).
-- 3. `restore_deleted_league(league, typed short name, staff account)`: our staff, through
--    the internal tool, within the 30 days. As remove_draft_league (0017): runs as its
--    caller, table owner only, for the league and staff account the transaction is set
--    to only, the league row locked first.
-- 4. `purge_deleted_league(cutoff)`: for the league set for the transaction only, once
--    it has been deleted for longer than 30 days by the database's clock (and at or
--    before `cutoff`): writes the platform log entry, removes its history through
--    purge_league_history (T-220), then every other row the league holds, its stored
--    export files and its queued jobs' rows included, and the league itself. People's
--    accounts and profiles are not touched (O-10). SECURITY DEFINER, as
--    purge_binned_games (0037), so the worker's nightly bin.empty job may call it inside
--    the league's fence; a league not deleted, or deleted too recently, is left alone.
--
-- Safe to run twice: the column is added only if missing, constraints are replaced,
-- functions replaced, grants repeat. Nothing is dropped or renamed (T-183).

-- 1. Who deleted it ------------------------------------------------------------------------

alter table public.leagues
  add column if not exists deleted_by_account_id uuid references public.accounts (id);

alter table public.leagues drop constraint if exists leagues_deleted_by_when;
alter table public.leagues add constraint leagues_deleted_by_when check (
  deleted_by_account_id is null or deleted_at is not null
);

comment on column public.leagues.deleted_by_account_id is
  'Who deleted the league (O-10, step 2.133), only while it is deleted; empty again once our staff restore it.';

-- 2. The platform log's actions ---------------------------------------------------------------

alter table platform.activity_log alter column actor_account_id drop not null;

alter table platform.activity_log drop constraint if exists platform_activity_log_action;
alter table platform.activity_log add constraint platform_activity_log_action check (
  action in ('leagues.remove_draft', 'leagues.restore_deleted', 'leagues.purge_deleted')
);

alter table platform.activity_log drop constraint if exists platform_activity_log_actor_when;
alter table platform.activity_log add constraint platform_activity_log_actor_when check (
  actor_account_id is not null or action = 'leagues.purge_deleted'
);

-- 3. Putting a deleted league back -------------------------------------------------------------

create or replace function public.restore_deleted_league(
  restored_league uuid,
  typed_slug text,
  staff_account uuid
) returns table (outcome text, entry_id uuid)
language plpgsql
volatile
set search_path = pg_catalog, pg_temp
as $$
declare
  found_league public.leagues;
  entry uuid;
begin
  perform public.require_view_of_every_league();
  if restored_league is null
     or public.current_league_id() is distinct from restored_league
     or staff_account is null
     or public.current_account_id() is distinct from staff_account then
    raise exception 'restore_deleted_league: the transaction is not set to that league and account'
      using errcode = 'insufficient_privilege';
  end if;

  select * into found_league from public.leagues l where l.id = restored_league for update;
  if not found then
    return query select 'not-found'::text, null::uuid;
    return;
  end if;
  if typed_slug is distinct from found_league.slug then
    return query select 'short-name-differs'::text, null::uuid;
    return;
  end if;
  if found_league.deleted_at is null then
    return query select 'not-deleted'::text, null::uuid;
    return;
  end if;
  -- Past its 30 days it is the nightly purge's, even on a night it has not run yet.
  if found_league.deleted_at <= now() - interval '30 days' then
    return query select 'too-late'::text, null::uuid;
    return;
  end if;

  insert into platform.activity_log
    (action, removed_league_id, league_slug, league_name, actor_account_id, details)
  values (
    'leagues.restore_deleted', found_league.id, found_league.slug, found_league.name,
    staff_account,
    jsonb_build_object(
      'ownerAccountId', found_league.owner_account_id,
      'deletedByAccountId', found_league.deleted_by_account_id,
      'deletedAt', found_league.deleted_at
    )
  )
  returning id into entry;

  update public.leagues
  set deleted_at = null, deleted_by_account_id = null
  where id = restored_league;
  return query select 'restored'::text, entry;
end
$$;

revoke all on function public.restore_deleted_league(uuid, text, uuid) from public;

comment on function public.restore_deleted_league(uuid, text, uuid) is
  'Puts back a league its owner deleted, within its 30 days, for the league and staff account this transaction is set to (step 2.133, O-10). Table owner only.';

-- 4. Erasing it after 30 days ---------------------------------------------------------------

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
  delete from public.exports where league_id = league;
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

select migration_log.revoke_hosted_api_roles();
