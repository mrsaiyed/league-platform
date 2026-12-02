-- 0063: a season's playoff bracket laid out by hand (step 2.304; P7 §4.5, S-4, S-303,
-- T-943).
--
-- `public.bracket_slots`: one row per slot of a season's bracket, by round (1 the first)
-- and place in its round. Each side is a team named by hand, a seed of the regular-season
-- standings, the winner of an earlier slot, or open; the slot's game is named once there
-- is one. Who fills a slot is worked out when the bracket is read (T-943): no winner is
-- stored, so a reopened or corrected game changes the slots after it with nothing to undo.
-- The admin saves the whole layout at once: the command removes the season's slots and
-- writes the new ones in one transaction.
--
-- A league's rows like any other: the league fence (row-level security, forced), select,
-- insert and delete for app_user (a layout is replaced, never edited in place; a league's
-- purge removes them, below). A team or game removed later empties that side or game.
-- `league_rows` and `purge_deleted_league` are 0057's with the table added (before games).
--
-- Made once: the table is new; functions are replaced. Nothing is dropped or renamed
-- (T-183).

create table public.bracket_slots (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  season_id uuid not null,
  round smallint not null,
  position smallint not null,
  home_kind text not null,
  home_team_id uuid,
  home_seed smallint,
  home_slot_id uuid,
  away_kind text not null,
  away_team_id uuid,
  away_seed smallint,
  away_slot_id uuid,
  game_id uuid,
  created_at timestamptz not null default now(),
  constraint bracket_slots_league_id_key unique (league_id, id),
  constraint bracket_slots_place_key unique (league_id, season_id, round, position),
  constraint bracket_slots_game_key unique (league_id, game_id),
  constraint bracket_slots_season foreign key (league_id, season_id)
    references public.seasons (league_id, id),
  constraint bracket_slots_home_team foreign key (league_id, home_team_id)
    references public.teams (league_id, id) on delete set null (home_team_id),
  constraint bracket_slots_away_team foreign key (league_id, away_team_id)
    references public.teams (league_id, id) on delete set null (away_team_id),
  constraint bracket_slots_home_slot foreign key (league_id, home_slot_id)
    references public.bracket_slots (league_id, id),
  constraint bracket_slots_away_slot foreign key (league_id, away_slot_id)
    references public.bracket_slots (league_id, id),
  constraint bracket_slots_game foreign key (league_id, game_id)
    references public.games (league_id, id) on delete set null (game_id),
  constraint bracket_slots_round_range check (round between 1 and 6),
  constraint bracket_slots_position_range check (position between 1 and 32),
  -- A side holds only what its kind names (a team side whose team was removed is empty).
  constraint bracket_slots_home_side check (
    (home_kind = 'team' and home_seed is null and home_slot_id is null)
    or (home_kind = 'seed' and home_seed between 1 and 64 and home_team_id is null and home_slot_id is null)
    or (home_kind = 'winner' and home_slot_id is not null and home_team_id is null and home_seed is null)
    or (home_kind = 'open' and num_nonnulls(home_team_id, home_seed, home_slot_id) = 0)
  ),
  constraint bracket_slots_away_side check (
    (away_kind = 'team' and away_seed is null and away_slot_id is null)
    or (away_kind = 'seed' and away_seed between 1 and 64 and away_team_id is null and away_slot_id is null)
    or (away_kind = 'winner' and away_slot_id is not null and away_team_id is null and away_seed is null)
    or (away_kind = 'open' and num_nonnulls(away_team_id, away_seed, away_slot_id) = 0)
  )
);

create index bracket_slots_by_home_team on public.bracket_slots (league_id, home_team_id);
create index bracket_slots_by_away_team on public.bracket_slots (league_id, away_team_id);
create index bracket_slots_by_home_slot on public.bracket_slots (league_id, home_slot_id);
create index bracket_slots_by_away_slot on public.bracket_slots (league_id, away_slot_id);

comment on table public.bracket_slots is
  'A slot of a season''s playoff bracket laid out by hand (step 2.304, S-4, T-943): its round and place, each side a team, a seed, the winner of an earlier slot or open, and its game; who fills it is worked out on reading, never stored.';

grant select, insert, delete on public.bracket_slots to app_user;
alter table public.bracket_slots enable row level security;
alter table public.bracket_slots force row level security;
create policy bracket_slots_league_fence on public.bracket_slots
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

-- 0057's league_rows, with the bracket's slots counted -----------------------------------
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
  union all select 'public.bracket_slots', count(*) from public.bracket_slots where league_id = wanted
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
  union all select 'public.old_site_plays', count(*) from public.old_site_plays where league_id = wanted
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
  'How many rows each table with a league_id column holds for one league (step 2.150; sites and site_releases since 0020, standings_coin_flips since 0025, exports since 0036, logos since 0046, email_deliveries and email_status.blocked_addresses since 0049, award_types and awards since 0055, sponsors since 0056, old_site_plays since 0057, bracket_slots since 0063): a written list of the tables, which a test checks against the catalog. Table owner only.';

-- 0057's purge_deleted_league, with the league's bracket slots removed --------------------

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
  -- 0063: a bracket's slot points at its season, teams, game and earlier slots.
  delete from public.bracket_slots where league_id = league;
  -- 0057: a game's plays from the old site point at its game.
  delete from public.old_site_plays where league_id = league;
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
