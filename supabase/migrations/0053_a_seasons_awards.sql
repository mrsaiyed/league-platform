-- 0053: a season's awards (step 2.282; T3 §awards; T-595 in part, S-282, T-921).
--
-- 1. `public.award_types`: an award the league gives (the source's weekly "Akhlaq",
--    "Player of the match", "MVP" and so on), named in the league's own words and
--    renamed by its admin. `source_key` is the old site's column a transfer made it
--    from (null for one made here); `cadence` is per round or per season.
-- 2. `public.awards`: an award given, in a season and, for a weekly one, a round,
--    naming a person or a team, or neither and keeping the old site's typed name as a
--    note when it matched nobody (never dropped). A round, person or team removed later
--    leaves the award with that link emptied, never removes it.
--
-- Both are a league's rows like any other: the league fence (row-level security,
-- forced), select, insert and update for app_user, no delete (a league's purge removes
-- them, below). `league_rows` and `purge_deleted_league` are 0049's with the two tables
-- added (awards before their types, both before rounds, teams, people and seasons).
--
-- Made once: the tables are new; functions are replaced. Nothing is dropped or renamed
-- (T-183).

create table public.award_types (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  name text not null,
  cadence text not null default 'round',
  source_key text,
  sort_order integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint award_types_league_id_key unique (league_id, id),
  constraint award_types_name_length check (length(btrim(name)) between 1 and 80),
  constraint award_types_cadence check (cadence in ('round', 'season')),
  constraint award_types_source_key_format check (
    source_key is null or source_key ~ '^[a-z][a-z0-9_]{0,39}$'
  ),
  constraint award_types_sort_order_range check (sort_order between 0 and 1000),
  constraint award_types_version_positive check (version > 0)
);

comment on table public.award_types is
  'An award a league gives (T3 §awards, step 2.282): its name in the league''s words, per round or per season, and the old site''s column a transfer made it from.';

create trigger award_types_on_update before update on public.award_types
  for each row execute function public.on_row_update('source_key');

grant select, insert, update on public.award_types to app_user;
alter table public.award_types enable row level security;
alter table public.award_types force row level security;
create policy award_types_league_fence on public.award_types
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

create table public.awards (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  season_id uuid not null,
  round_id uuid,
  award_type_id uuid not null,
  person_id uuid,
  team_id uuid,
  -- The old site's typed name when it matched nobody of the season (kept, never dropped).
  note text,
  sort_order integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint awards_league_id_key unique (league_id, id),
  constraint awards_season foreign key (league_id, season_id)
    references public.seasons (league_id, id),
  constraint awards_round foreign key (league_id, round_id)
    references public.rounds (league_id, id) on delete set null (round_id),
  constraint awards_award_type foreign key (league_id, award_type_id)
    references public.award_types (league_id, id),
  constraint awards_person foreign key (league_id, person_id)
    references public.people (league_id, id) on delete set null (person_id),
  constraint awards_team foreign key (league_id, team_id)
    references public.teams (league_id, id) on delete set null (team_id),
  constraint awards_one_winner check (num_nonnulls(person_id, team_id, note) <= 1),
  constraint awards_note_length check (note is null or length(btrim(note)) between 1 and 120),
  constraint awards_sort_order_range check (sort_order between 0 and 1000),
  constraint awards_version_positive check (version > 0)
);

create index awards_by_season on public.awards (league_id, season_id, round_id);
create index awards_by_type on public.awards (league_id, award_type_id);
create index awards_by_person on public.awards (league_id, person_id);
create index awards_by_team on public.awards (league_id, team_id);

comment on table public.awards is
  'An award given (T3 §awards, step 2.282): in a season and round, to a person or a team, or with the old site''s name kept as a note when it matched nobody.';

create trigger awards_on_update before update on public.awards
  for each row execute function public.on_row_update('season_id', 'award_type_id');

grant select, insert, update on public.awards to app_user;
alter table public.awards enable row level security;
alter table public.awards force row level security;
create policy awards_league_fence on public.awards
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

-- 0049's league_rows, with the two tables counted -----------------------------------------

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
  'How many rows each table with a league_id column holds for one league (step 2.150; sites and site_releases since 0020, standings_coin_flips since 0025, exports since 0036, logos since 0046, email_deliveries and email_status.blocked_addresses since 0049): a written list of the tables, which a test checks against the catalog. Table owner only.';

-- 0046's purge_deleted_league, with the league's email deliveries removed ------------------------
-- 0049's purge_deleted_league, with the league's awards and award types removed ----------------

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
  -- 0053: an award points at its type, round, team, person and season.
  delete from public.awards where league_id = league;
  delete from public.award_types where league_id = league;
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

