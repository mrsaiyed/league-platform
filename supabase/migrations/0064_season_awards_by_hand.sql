-- 0064: the season's own awards, and awards given and removed by hand (step 2.305; P5 §4
-- "Awards", T-944, S-305, S-306).
--
-- 1. `public.award_types.removed_at`: an award the admin removed. It is marked, never
--    deleted, so a transfer run again (whose rows are found by ids worked out from the
--    source, T-608) leaves it removed rather than bringing it back, as a removed sponsor is.
-- 2. `public.awards.removed_at`: an award given that the admin removed, the same way.
--
-- 3. A new league starts with the five season awards (S-305), written by its maker. The
--    draft-removal check (`league_removal_problems`, 0030) is copied unchanged but for one
--    condition: the league's award types are none, or some of the five, each untouched
--    (its key, once a season, version 1, not removed); an award given is still refused.
--    `remove_draft_league` (0020) is copied unchanged but for removing those rows with
--    the league.
--
-- No grant changes: app_user keeps select, insert and update and still deletes nothing (a
-- league's purge removes the rows, 0055). The league fence is the tables' own (0055).
--
-- Made once: the columns are new and empty to start. Nothing is dropped or renamed (T-183).

alter table public.award_types add column removed_at timestamptz;
alter table public.awards add column removed_at timestamptz;

comment on column public.award_types.removed_at is
  'When the league''s admin removed this award (step 2.305): kept, so a transfer run again leaves it removed.';
comment on column public.awards.removed_at is
  'When the league''s admin removed this award given (step 2.305): kept, so a transfer run again leaves it removed.';

-- 3. The draft-removal check and the removal, accepting untouched starting awards ----------

create or replace function public.league_removal_problems(wanted uuid) returns text[]
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  found_league public.leagues;
  problems text[] := '{}';
  maker uuid;
  counted record;
begin
  perform public.require_view_of_every_league();
  select * into found_league from public.leagues l where l.id = wanted;
  if not found then
    return array['not-found'];
  end if;

  -- The league itself: in draft, not in the bin, never changed since it was made
  -- (every change moves `version`, 0002), and with no agreement or wording of its own.
  if found_league.status <> 'draft' then
    problems := problems || ('state:' || found_league.status);
  end if;
  if found_league.deleted_at is not null then
    problems := problems || 'in-bin'::text;
  end if;
  if found_league.version <> 1
     or found_league.agreement is not null
     or found_league.wording <> '{"version": 1}'::jsonb then
    problems := problems || 'league-changed'::text;
  end if;

  -- Its one program: the default one createLeague made, never changed.
  if (select count(*) from public.programs p where p.league_id = wanted) <> 1
     or not exists (
       select 1 from public.programs p
       where p.league_id = wanted and p.is_default and p.deleted_at is null and p.version = 1
     ) then
    problems := problems || 'program-changed'::text;
  end if;

  -- At most one season: in draft, not in the bin, with the statistics it was made
  -- with, and exactly as the maker leaves it: made (its rules, if any, in the same
  -- statement, 0030), then made the current one (version 2 and current). A season
  -- changed in any other way, its rules included, even once, is refused.
  if (select count(*) from public.seasons s where s.league_id = wanted) > 1
     or exists (
       select 1 from public.seasons s
       where s.league_id = wanted
         and (s.status <> 'draft' or s.deleted_at is not null
              or not (s.version = 2 and s.is_current)
              or s.stat_keys <> '{}')
     ) then
    problems := problems || 'season-changed'::text;
  end if;

  -- The activity log: only what the maker writes. One `leagues.create`, at most one
  -- `leagues.create_season`, both by the same account, and nothing else at all.
  select g.actor_account_id into maker
  from public.activity_log g where g.league_id = wanted and g.action = 'leagues.create';
  if (select count(*) from public.activity_log g
      where g.league_id = wanted and g.action = 'leagues.create') <> 1
     or maker is null
     or (select count(*) from public.activity_log g
         where g.league_id = wanted and g.action = 'leagues.create_season') > 1
     or exists (
       select 1 from public.activity_log g
       where g.league_id = wanted
         and (g.action not in ('leagues.create', 'leagues.create_season')
              or g.actor_account_id is distinct from maker)
     ) then
    problems := problems || 'activity'::text;
  end if;

  -- Its site (0020): none, or exactly the one the maker gives a new league with it: a
  -- first release published by the maker, and the site pointing at it, never changed
  -- since (version 1). A second release, or any change to the draft, is refused.
  if (select count(*) from public.site_releases r where r.league_id = wanted) > 1
     or (select count(*) from public.sites s where s.league_id = wanted)
        <> (select count(*) from public.site_releases r where r.league_id = wanted)
     or exists (
       select 1 from public.site_releases r
       where r.league_id = wanted
         and (r.number <> 1 or r.published_by_account_id is distinct from maker)
     )
     or exists (
       select 1 from public.sites s
       where s.league_id = wanted
         and (s.version <> 1
              or s.published_release_id is null
              or not exists (
                select 1 from public.site_releases r
                where r.league_id = wanted and r.id = s.published_release_id
              ))
     ) then
    problems := problems || 'site-changed'::text;
  end if;

  -- Every other table with a league_id column: nothing at all. Grants (even ended
  -- ones), invitations, settings, people, teams, games, jobs, receipts, support
  -- visits, a former short name, anything in the bin, and any table added later.
  -- Its starting season awards (0064, step 2.305): none, or some of the five the maker
  -- writes, each exactly as written: known by its key, once a season, never changed
  -- (version 1) and never removed. An award the admin added, renamed or removed is
  -- refused; one given is refused below (public.awards counts as any other table).
  if (select count(*) from public.award_types t where t.league_id = wanted) > 5
     or exists (
       select 1 from public.award_types t
       where t.league_id = wanted
         and (t.source_key is null
              or t.source_key not in ('champ', 'mvp', 'scoring', 'playoffs_mvp', 'dpoy')
              or t.cadence <> 'season'
              or t.version <> 1
              or t.removed_at is not null)
     ) then
    problems := problems || 'award-types-changed'::text;
  end if;

  for counted in select * from public.league_rows(wanted) loop
    if counted.table_name in (
      'public.programs', 'public.seasons', 'public.activity_log',
      'public.sites', 'public.site_releases', 'public.award_types'
    ) then
      continue;
    end if;
    if counted.row_count > 0 then
      problems := problems || ('rows:' || counted.table_name || ':' || counted.row_count);
    end if;
  end loop;
  return problems;
end
$$;

revoke all on function public.league_removal_problems(uuid) from public;

create or replace function public.remove_draft_league(
  removed_league uuid,
  typed_slug text,
  staff_account uuid,
  shown_version integer,
  shown_created_at timestamptz,
  typed_owner_email text
) returns table (outcome text, problems text[], entry_id uuid)
language plpgsql
volatile
set search_path = pg_catalog, pg_temp
as $$
declare
  found_league public.leagues;
  found_problems text[];
  owner_email text;
  owner_signed_in boolean;
  maker uuid;
  entry uuid;
begin
  perform public.require_view_of_every_league();
  -- The league fence the other way round: only the league, and the staff member,
  -- this transaction is set to, never one named by an argument alone.
  if removed_league is null
     or public.current_league_id() is distinct from removed_league
     or staff_account is null
     or public.current_account_id() is distinct from staff_account then
    raise exception 'remove_draft_league: the transaction is not set to that league and account'
      using errcode = 'insufficient_privilege';
  end if;

  -- Locked first: a row added to any league table takes a share lock on this row
  -- (every league_id links to leagues), so nothing can be added between the checks
  -- below and the delete; whatever was added before is seen by them.
  select * into found_league from public.leagues l where l.id = removed_league for update;
  if not found then
    return query select 'not-found'::text, '{}'::text[], null::uuid;
    return;
  end if;
  -- The very league the plan showed: the same row, unchanged since.
  if shown_version is distinct from found_league.version
     or shown_created_at is distinct from found_league.created_at then
    return query select 'changed-since-plan'::text, '{}'::text[], null::uuid;
    return;
  end if;
  if typed_slug is distinct from found_league.slug then
    return query select 'short-name-differs'::text, '{}'::text[], null::uuid;
    return;
  end if;
  found_problems := public.league_removal_problems(removed_league);
  if cardinality(found_problems) > 0 then
    return query select 'in-use'::text, found_problems, null::uuid;
    return;
  end if;
  -- An owner who has signed in (or was erased) will find their league gone: the
  -- person must also type the owner's email, exactly. Read after the lock, so a
  -- sign-in that landed since the plan is seen.
  select a.email, a.sign_in_id is not null or a.email like '%@erased.invalid'
    into owner_email, owner_signed_in
  from public.accounts a where a.id = found_league.owner_account_id;
  if owner_signed_in is distinct from false and typed_owner_email is distinct from owner_email then
    return query select 'owner-email-differs'::text, '{}'::text[], null::uuid;
    return;
  end if;

  -- Written before anything goes, in the same transaction: the entry exists exactly
  -- when the league is gone. Besides the league, it keeps what its own two log rows
  -- said, which go with it: who made it and when, and who plays (ids, a time and a
  -- fixed word only, T-220).
  select g.actor_account_id into maker
  from public.activity_log g where g.league_id = removed_league and g.action = 'leagues.create';
  insert into platform.activity_log
    (action, removed_league_id, league_slug, league_name, actor_account_id, details)
  values (
    'leagues.remove_draft', found_league.id, found_league.slug, found_league.name,
    staff_account,
    jsonb_build_object(
      'ownerAccountId', found_league.owner_account_id,
      'madeByAccountId', maker,
      'madeAt', found_league.created_at,
      'audience', found_league.audience
    )
  )
  returning id into entry;

  -- The league's own two log rows and its first release go with it: the history rule
  -- lets them through for this league only, until the setting is put back (T-220). The
  -- site points at the release, so it goes first.
  perform set_config('srleagues.history_purge', removed_league::text, true);
  delete from public.activity_log where league_id = removed_league;
  delete from public.sites where league_id = removed_league;
  delete from public.site_releases where league_id = removed_league;
  perform set_config('srleagues.history_purge', '', true);

  -- Its untouched starting awards (0064): the checks above let only those through.
  delete from public.award_types where league_id = removed_league;
  delete from public.seasons where league_id = removed_league;
  delete from public.programs where league_id = removed_league;
  delete from public.leagues where id = removed_league;
  return query select 'removed'::text, '{}'::text[], entry;
end
$$;

revoke all on function public.remove_draft_league(uuid, text, uuid, integer, timestamptz, text)
  from public;
