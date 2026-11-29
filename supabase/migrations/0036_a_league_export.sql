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
  -- Why an export could not be built, shown on the Export page (S-144): only 'too-large'
  -- (past 64 MB) so far.
  failure text,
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
  constraint exports_failure_when check ((status = 'failed') = (failure is not null)),
  constraint exports_failure_known check (failure is null or failure in ('too-large')),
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

-- 0035's empty_person_in_place, changed only to expire the league's exports (T-563) -------------
--
-- Erasing a person (empty_person, erase_account and the bin's purge all come here) also
-- expires and empties every export of the person's league that holds a file, so the erased
-- name, address and birth date cannot be downloaded for the rest of the 24 hours, nor kept
-- by a league that never exports again; and it first takes the league's export lock, which
-- an export's build takes before it reads, so the two never interleave. The rest is 0035's
-- text unchanged.

create or replace function public.empty_person_in_place(given_league uuid, given_person uuid)
returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  addresses text[];
  linked uuid[];
begin
  -- 0036 (T-563): the league's export lock, the key an export's build takes before it
  -- reads (lock-export-build.ts), shared here so erasures do not wait on each other. A
  -- build that is running is waited for (and its file emptied below); a build that starts
  -- now waits for this erasure to commit and reads the person emptied.
  perform pg_advisory_xact_lock_shared(hashtextextended('league_exports:' || given_league::text, 0));
  -- Locked first, so a second erasure at the same time (a double click, a second tab)
  -- waits for this one and then finds nothing left to empty (T-550).
  perform 1 from public.people p
  where p.league_id = given_league
    and (p.id = given_person or p.merged_into_id = given_person)
  for update;
  if not found then
    return 'not-found';
  end if;
  if not exists (
    select 1 from public.people p
    where p.league_id = given_league
      and (p.id = given_person or p.merged_into_id = given_person)
      and (p.first_name <> '' or p.last_name <> '' or p.public_name is not null
        or p.previous_first_name is not null or p.previous_last_name is not null
        or p.contact_email is not null or p.birth_date is not null or p.profile_id is not null
        or p.visibility <> 'removed')
  ) then
    return 'already-erased';
  end if;

  select coalesce(array_agg(lower(p.contact_email)) filter (where p.contact_email is not null), '{}'),
         coalesce(array_agg(p.profile_id) filter (where p.profile_id is not null), '{}')
  into addresses, linked
  from public.people p
  where p.league_id = given_league
    and (p.id = given_person or p.merged_into_id = given_person);

  -- An import of the league that names them (an uploaded fixture file is the admin's own
  -- text, but it could) keeps its row and what it created (ids and numbers only) and
  -- loses the file's name and its report, which says only that it was cleared (T-531).
  -- Done before the person is emptied, as it reads what they held. An import names them
  -- if its file name (without a .csv, .tsv, .txt or .xls(x) ending), report or record of
  -- what it made holds their id, an address of theirs as a whole address (between
  -- characters that cannot be part of one, a sentence's last full stop allowed), or their
  -- birth date together with a full name of theirs (now, before a rename, or a name
  -- shown of two words or more), each as whole words; never a full name alone, which an
  -- unrelated person can share (T-532). So al@ does not clear an import naming sal@, and
  -- "Al Bo" does not clear one naming "Hal Bot".
  update public.imports im
  set file_name = null,
      report = jsonb_build_object(
        'version', 1,
        'fileProblem', 'This file was cleared because it named a person whose record was erased.',
        'fixtures', '[]'::jsonb,
        'problems', '[]'::jsonb,
        'omittedProblems', 0,
        'problemsNote', null,
        'warnings', '[]'::jsonb,
        'rowsRead', 0,
        'columnsFound', '[]'::jsonb
      )
  where im.league_id = given_league
    and exists (
      select 1
      from public.people p
      cross join lateral (
        select lower(
          regexp_replace(coalesce(im.file_name, ''), '\.(csv|tsv|txt|xlsx?)$', '', 'i')
          || ' ' || regexp_replace(im.report::text || ' ' || im.created::text, '\\[nrtbf]', ' ', 'g')
        ) as body
      ) f
      cross join lateral (
        select ' ' || regexp_replace(f.body, '[^[:alnum:]]+', ' ', 'g') || ' ' as words
      ) w
      where p.league_id = given_league
        and (p.id = given_person or p.merged_into_id = given_person)
        and (
          position(p.id::text in f.body) > 0
          or (
            p.contact_email is not null
            and exists (
              select 1
              from regexp_split_to_table(f.body, '[^a-z0-9._%+@-]+') as t(token)
              where lower(p.contact_email) in (t.token, rtrim(t.token, '.'))
            )
          )
          or (
            p.birth_date is not null
            and position(' ' || regexp_replace(p.birth_date::text, '[^[:alnum:]]+', ' ', 'g') || ' '
                         in w.words) > 0
            and exists (
              select 1
              from unnest(array[
                lower(nullif(btrim(p.first_name || ' ' || p.last_name), '')),
                lower(nullif(btrim(coalesce(p.previous_first_name, '') || ' ' || coalesce(p.previous_last_name, '')), '')),
                case when btrim(p.public_name) like '% %' then lower(btrim(p.public_name)) end
              ]) as n
              cross join lateral (
                select nullif(btrim(regexp_replace(n, '[^[:alnum:]]+', ' ', 'g')), '') as said
              ) s
              where s.said is not null and position(' ' || s.said || ' ' in w.words) > 0
            )
          )
        )
    );

  update public.people p
  set first_name = '',
      last_name = '',
      public_name = null,
      previous_first_name = null,
      previous_last_name = null,
      contact_email = null,
      birth_date = null,
      profile_id = null,
      visibility = 'removed'
  where p.league_id = given_league
    and (p.id = given_person or p.merged_into_id = given_person);

  -- The family's profile that was linked (S-141), once no person of any league links to it
  -- and no account holds it as its own ('self'): an adult's own profile stays, the
  -- account's, which deletes it with erase_account. Each delete reads the rows as they
  -- were before it, so the 'self' row a kept profile has is still seen.
  delete from public.profile_access pa
  where pa.profile_id = any (linked)
    and not exists (select 1 from public.people o where o.profile_id = pa.profile_id)
    and not exists (
      select 1 from public.profile_access own
      where own.profile_id = pa.profile_id and own.relation = 'self'
    );
  delete from public.profiles pr
  where pr.id = any (linked)
    and not exists (select 1 from public.people o where o.profile_id = pr.id)
    and not exists (
      select 1 from public.profile_access own
      where own.profile_id = pr.id and own.relation = 'self'
    );

  update public.invitations i
  set email = i.id::text || '@erased.invalid',
      cancelled_at = coalesce(i.cancelled_at, now())
  where i.league_id = given_league
    and i.accepted_by_account_id is null
    and lower(i.email) = any (addresses);
  -- 0036 (T-563): an export of the league holds the person as they were, so erasing them
  -- also expires every export of the league that holds a file: the row stays, marked
  -- expired, its file gone, and a new export can be asked for. An export still being built
  -- moves on a version, so a build that read the person before this erasure cannot save
  -- what it read (its save is at the version it read) and builds again. One statement over
  -- both: a build's save not yet committed is waited for and the row re-checked as saved,
  -- so a row that became ready meanwhile is still expired (two statements let it slip).
  update public.exports e
  set status = case when e.status = 'ready' then 'expired' else e.status end,
    file = null,
    file_name = null,
    version = e.version + 1
  where e.league_id = given_league and e.status in ('ready', 'preparing');
  return 'erased';
end
$$;

comment on function public.empty_person_in_place(uuid, uuid) is
  'Erases a league''s person in place (T-52, T-527): name, names before a rename, birth date, contact email and profile link emptied, the name request set to removed, the lines kept; the league''s unaccepted invitations to their address lose it, an import that names them (their id, a whole address, or a birth date with a full name as whole words, never a full name alone) loses both (T-531, T-532), every export of the league holding a file is expired and loses it and one being built moves on a version, under the league''s export lock that a build also takes (0036, T-563), and the family profile that was linked goes once no person links to it and no account holds it as its own (S-141). Answers erased, already-erased or not-found (T-550). The tables'' owner''s only (0035, exports since 0036).';

revoke all on function public.empty_person_in_place(uuid, uuid) from public;

select migration_log.revoke_hosted_api_roles();
