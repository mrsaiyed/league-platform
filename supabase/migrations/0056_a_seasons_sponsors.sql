-- 0056: a season's sponsors (step 2.283; T3 §sponsors; T-595 brought forward, T-935).
--
-- `public.sponsors`: a sponsor of a season, with its tier in the league's words ("Title
-- sponsor"), an optional division it sponsors, a name, an optional link and a place in
-- the season's order. `source_key` is the old site's row a transfer made it from (null
-- for one an admin added). A removed sponsor keeps its row with `removed_at` set, so a
-- second transfer finds it by its id and does not bring it back (T-935). T3's `logo`
-- and `team_id` wait until a sponsor can carry a picture or sponsor a team: added then,
-- never renamed (T-183).
--
-- A league's rows like any other: the league fence (row-level security, forced),
-- select, insert and update for app_user, no delete (a league's purge removes them,
-- below). `league_rows` and `purge_deleted_league` are 0055's with the table added
-- (before divisions and seasons).
--
-- Made once: the table is new; functions are replaced. Nothing is dropped or renamed
-- (T-183).

create table public.sponsors (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  season_id uuid not null,
  division_id uuid,
  tier text not null,
  name text not null,
  link text,
  source_key text,
  sort_order integer not null default 0,
  removed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sponsors_league_id_key unique (league_id, id),
  constraint sponsors_season foreign key (league_id, season_id)
    references public.seasons (league_id, id),
  constraint sponsors_division foreign key (league_id, division_id)
    references public.divisions (league_id, id) on delete set null (division_id),
  constraint sponsors_tier_length check (length(btrim(tier)) between 1 and 60),
  constraint sponsors_name_length check (length(btrim(name)) between 1 and 80),
  constraint sponsors_link_format check (
    link is null or (length(link) <= 300 and link ~ '^https?://[^\s]+$')
  ),
  constraint sponsors_source_key_length check (
    source_key is null or length(source_key) between 1 and 200
  ),
  constraint sponsors_sort_order_range check (sort_order between 0 and 1000),
  constraint sponsors_version_positive check (version > 0)
);

create index sponsors_by_season on public.sponsors (league_id, season_id, sort_order);
create index sponsors_by_division on public.sponsors (league_id, division_id);

comment on table public.sponsors is
  'A sponsor of a season (T3 §sponsors, step 2.283): its tier in the league''s words, an optional division, a name, an optional link and its order; a removed one is kept with removed_at so a transfer does not bring it back.';

create trigger sponsors_on_update before update on public.sponsors
  for each row execute function public.on_row_update('season_id', 'source_key');

grant select, insert, update on public.sponsors to app_user;
alter table public.sponsors enable row level security;
alter table public.sponsors force row level security;
create policy sponsors_league_fence on public.sponsors
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

-- 0055's league_rows, with the sponsors counted -------------------------------------------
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
  union all select 'public.award_types', count(*) from public.award_types where league_id = wanted
  union all select 'public.awards', count(*) from public.awards where league_id = wanted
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
  union all select 'public.sponsors', count(*) from public.sponsors where league_id = wanted
  union all select 'public.stages', count(*) from public.stages where league_id = wanted
  union all select 'public.standings_adjustments', count(*) from public.standings_adjustments where league_id = wanted
  union all select 'public.standings_coin_flips', count(*) from public.standings_coin_flips where league_id = wanted
  union all select 'public.standings_rows', count(*) from public.standings_rows where league_id = wanted
  union all select 'public.support_access_log', count(*) from public.support_access_log where league_id = wanted
  union all select 'public.teams', count(*) from public.teams where league_id = wanted
  union all select 'public.venues', count(*) from public.venues where league_id = wanted
  union all select 'email_status.blocked_addresses', count(*) from email_status.blocked_addresses where league_id = wanted;
end
$$;

revoke all on function public.league_rows(uuid) from public;

comment on function public.league_rows(uuid) is
  'How many rows each table with a league_id column holds for one league (step 2.150; sites and site_releases since 0020, standings_coin_flips since 0025, exports since 0036, logos since 0046, email_deliveries and email_status.blocked_addresses since 0049, award_types and awards since 0055, sponsors since 0056): a written list of the tables, which a test checks against the catalog. Table owner only.';

-- 0055's purge_deleted_league, with the league's sponsors removed ----------------------------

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
  delete from email_status.blocked_addresses where league_id = league;
  delete from public.exports where league_id = league;
  -- 0055: an award points at its type, round, team, person and season.
  delete from public.awards where league_id = league;
  delete from public.award_types where league_id = league;
  -- 0056: a sponsor points at its season and division.
  delete from public.sponsors where league_id = league;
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

