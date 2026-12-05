-- 0066: a form's one-time answers, kept where every copy of the web app reads them (step
-- 2.251; T-9, T-444, T-986).
--
-- `public.form_answers`: what the web app said to a form, for a short while. Two kinds:
-- `notice`, the one-time "Saved" or "refused" sentence a page says once after a save, with
-- what was typed in a refused form (saved-notice.ts), keyed to the person in this league
-- and kept for one minute; and `request`, the kept answer to a form sent twice (a double
-- tap), keyed to a digest of who sent it, in which league, its one-time token and exactly
-- what it held (same-request.ts), kept ten minutes. A request still being answered has no
-- body yet and a `claim`: another copy given the same post waits for its body. A notice is
-- removed by the page that takes it; anything past `expires_at` is removed by the next
-- save in the same league, by the league's purge and with a draft league. The database's
-- own clock sets every time, so every copy agrees.
--
-- A league's rows like any other: the league fence (row-level security, forced), select,
-- insert, update and delete for app_user (a taken notice is gone). `league_rows`,
-- `purge_deleted_league`, `league_removal_problems` and `remove_draft_league` are 0063's
-- and 0064's with the table added.
--
-- Made once: the table is new; functions are replaced. Nothing is dropped or renamed
-- (T-183).

create table public.form_answers (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  kind text not null,
  holder text not null,
  claim uuid not null default gen_random_uuid(),
  body jsonb,
  expires_at timestamptz not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint form_answers_league_id_key unique (league_id, id),
  constraint form_answers_holder_key unique (league_id, kind, holder),
  constraint form_answers_kind check (kind in ('notice', 'request')),
  constraint form_answers_holder_length check (length(holder) between 1 and 200),
  constraint form_answers_body_document check (
    body is null
    or (jsonb_typeof(body) = 'object'
        and jsonb_typeof(body -> 'version') = 'number'
        and (body ->> 'version')::numeric = 1)
  ),
  constraint form_answers_body_size check (body is null or octet_length(body::text) <= 65536),
  constraint form_answers_notice_has_body check (kind = 'request' or body is not null),
  constraint form_answers_version_positive check (version > 0)
);

create index form_answers_by_expiry on public.form_answers (league_id, expires_at);

comment on table public.form_answers is
  'What the web app said to a form, for a short while, where every copy reads it (step 2.251, T-986): a one-time notice (a minute) or the kept answer to a form sent twice (ten minutes); removed when taken or past expires_at.';

create trigger form_answers_on_update before update on public.form_answers
  for each row execute function public.on_row_update('kind', 'holder');

grant select, insert, update, delete on public.form_answers to app_user;
alter table public.form_answers enable row level security;
alter table public.form_answers force row level security;
create policy form_answers_league_fence on public.form_answers
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

-- 0063's league_rows, with the form answers counted ----------------------------------------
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

-- 0063's purge_deleted_league, with the league's form answers removed ----------------------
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

-- 0064's league_removal_problems: a draft league's form answers are no reason to keep it ---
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
      'public.sites', 'public.site_releases', 'public.award_types',
      'public.form_answers'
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

-- 0064's remove_draft_league, with its form answers removed --------------------------------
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
  -- 0066: what its forms were answered, a minute's or ten minutes' worth.
  delete from public.form_answers where league_id = removed_league;
  delete from public.award_types where league_id = removed_league;
  delete from public.seasons where league_id = removed_league;
  delete from public.programs where league_id = removed_league;
  delete from public.leagues where id = removed_league;
  return query select 'removed'::text, '{}'::text[], entry;
end
$$;
