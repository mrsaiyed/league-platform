-- 0070: where a team is (step 2.353; T3 §4 and §7; S-404, S-405, S-415; T-1093, T-1094).
--
-- A team's place is its home venue's point when that venue has one and is not in the bin,
-- else its own typed place's point, else its club's (a school's) point, else none. What
-- the admin typed (a ZIP code or "Town, ST") is kept as typed, with the point it was found
-- at WHEN SAVED (T-1092): reading never looks a place up again, so a new edition of the
-- bundled tables never moves a team silently. A venue's ZIP code is kept the same way.
--
-- `public.clubs` is new (T3 §4: a member organization, a school). This migration gives it
-- only what S-415 needs: a name, a short name and a place given once, which every team of
-- the club takes unless the team has its own. Its logo and colors wait for `assets`; club
-- scopes for role grants stay refused (0008's role_grants_scope_available is unchanged).
--
-- Every place column is staff only (S-405, T-1094): no public read selects them, which a
-- test holds every public read of a team or venue to.

-- Clubs (schools) ------------------------------------------------------------------------
create table public.clubs (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  slug text not null,
  name text not null,
  place_text text,
  place_lat numeric(7, 4),
  place_lon numeric(7, 4),
  deleted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clubs_league_id_key unique (league_id, id),
  constraint clubs_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  constraint clubs_name_length check (length(btrim(name)) between 1 and 80),
  constraint clubs_place_text_length check (
    place_text is null or length(btrim(place_text)) between 1 and 80
  ),
  constraint clubs_place_lat_range check (place_lat between -90 and 90),
  constraint clubs_place_lon_range check (place_lon between -180 and 180),
  constraint clubs_place_point_whole check ((place_lat is null) = (place_lon is null)),
  constraint clubs_place_point_typed check (place_lat is null or place_text is not null),
  constraint clubs_version_positive check (version > 0)
);

create unique index clubs_slug_key on public.clubs (league_id, slug) where deleted_at is null;

comment on table public.clubs is
  'A member organization, a school (T3 §4, step 2.353, S-415): its place is given once and every team of it takes it, unless the team has its own. Logo and colors wait for assets.';

create trigger clubs_on_update before update on public.clubs
  for each row execute function public.on_row_update();

grant select, insert, update on public.clubs to app_user;
alter table public.clubs enable row level security;
alter table public.clubs force row level security;
create policy clubs_league_fence on public.clubs
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

-- A team's home venue, its own place and its club ---------------------------------------
alter table public.teams
  add column club_id uuid,
  add column home_venue_id uuid,
  add column place_text text,
  add column place_lat numeric(7, 4),
  add column place_lon numeric(7, 4);

alter table public.teams
  add constraint teams_club foreign key (league_id, club_id)
    references public.clubs (league_id, id),
  -- A home gym purged from the bin (30 days on, purge-binned.ts) leaves the team with no
  -- home gym, never refuses the purge: only the gym column is cleared, never the league's
  -- (0055's form). The team's typed or school place is then its place (S-427).
  add constraint teams_home_venue foreign key (league_id, home_venue_id)
    references public.venues (league_id, id) on delete set null (home_venue_id),
  add constraint teams_place_text_length check (
    place_text is null or length(btrim(place_text)) between 1 and 80
  ),
  add constraint teams_place_lat_range check (place_lat between -90 and 90),
  add constraint teams_place_lon_range check (place_lon between -180 and 180),
  add constraint teams_place_point_whole check ((place_lat is null) = (place_lon is null)),
  add constraint teams_place_point_typed check (place_lat is null or place_text is not null);

create index teams_by_club on public.teams (league_id, club_id) where club_id is not null;
create index teams_by_home_venue on public.teams (league_id, home_venue_id)
  where home_venue_id is not null;

-- A venue's ZIP code and its point -------------------------------------------------------
alter table public.venues
  add column postal_code text,
  add column place_lat numeric(7, 4),
  add column place_lon numeric(7, 4);

alter table public.venues
  add constraint venues_postal_code_format check (postal_code ~ '^[0-9]{5}$'),
  add constraint venues_place_lat_range check (place_lat between -90 and 90),
  add constraint venues_place_lon_range check (place_lon between -180 and 180),
  add constraint venues_place_point_whole check ((place_lat is null) = (place_lon is null)),
  add constraint venues_place_point_typed check (place_lat is null or postal_code is not null);

-- 0066's league_rows, with the clubs counted ---------------------------------------------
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
  union all select 'public.clubs', count(*) from public.clubs where league_id = wanted
  union all select 'public.courts', count(*) from public.courts where league_id = wanted
  union all select 'public.divisions', count(*) from public.divisions where league_id = wanted
  union all select 'public.email_deliveries', count(*) from public.email_deliveries where league_id = wanted
  union all select 'public.exports', count(*) from public.exports where league_id = wanted
  union all select 'public.form_answers', count(*) from public.form_answers where league_id = wanted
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

-- 0066's purge_deleted_league, with the league's clubs removed after its teams ---------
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
  -- 0066: what a form was answered (short-lived, nothing points at it).
  delete from public.form_answers where league_id = league;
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
  -- 0070: a team points at its club (a school), so the clubs go after the teams.
  delete from public.clubs where league_id = league;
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
