-- 0036: a league's export (step 2.132, O-9, T-86, T-553 to T-556).
--
-- An owner or admin asks for an export of everything; the worker's `exports.build` job
-- reads the league's teams, people, rosters, games, statistics, standings and settings,
-- writes one spreadsheet file (CSV) of each, puts them in one zip file and keeps it in
-- the export's own row until it is collected (T-554: there is no file store yet; the
-- file is capped at 64 MB). The link to it works for 24 hours and only for the person
-- who asked (T-86): expires_at says until when, account_id says who.
--
-- request_key is unique in its league, so one request sent twice makes one export
-- (T-555). The job holds only the export's id; run twice, it finds the export ready and
-- changes nothing (T-137).
--
-- Fenced by league like every league table (T-61). app_user may read, add and update,
-- never delete: an export stays as the record of what left the product; it is its file
-- that goes (an 'expired' export holds none).

create table public.exports (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  account_id uuid not null references public.accounts (id),
  request_key text not null,
  status text not null default 'preparing',
  file_name text,
  file bytea,
  ready_at timestamptz,
  expires_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exports_league_id_key unique (league_id, id),
  constraint exports_request_key unique (league_id, request_key),
  constraint exports_request_key_length check (length(request_key) between 1 and 200),
  -- Being built, ready to collect, could not be built, or past its 24 hours (file gone).
  constraint exports_status check (status in ('preparing', 'ready', 'failed', 'expired')),
  constraint exports_file_when check ((status = 'ready') = (file is not null)),
  constraint exports_file_name_when check ((file is null) = (file_name is null)),
  constraint exports_file_name_length check (
    file_name is null or length(file_name) between 1 and 255
  ),
  constraint exports_file_size check (file is null or octet_length(file) <= 67108864),
  constraint exports_ready_when check (
    (status in ('ready', 'expired')) = (ready_at is not null and expires_at is not null)
  ),
  constraint exports_expires_after_ready check (expires_at is null or expires_at > ready_at),
  constraint exports_version_positive check (version > 0)
);

create index exports_league_recent on public.exports (league_id, created_at);

comment on table public.exports is
  'A league''s export (O-9, step 2.132): who asked, where it stands, and the zip of spreadsheet files until it expires 24 hours after it is ready (T-86).';

-- Who asked, and for which request, never change.
create trigger exports_on_update before update on public.exports
  for each row execute function public.on_row_update('account_id', 'request_key');

grant select, insert, update on public.exports to app_user;

alter table public.exports enable row level security;
alter table public.exports force row level security;

create policy exports_league_fence on public.exports
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

-- 0025's league_rows, with exports in its list ---------------------------------------------------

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
  'How many rows each table with a league_id column holds for one league (step 2.150; sites and site_releases since 0020, standings_coin_flips since 0025, exports since 0036): a written list of the tables, which a test checks against the catalog. Table owner only.';

select migration_log.revoke_hosted_api_roles();
