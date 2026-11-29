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
-- 2. The platform log's fixed list of actions grows by the three this adds:
--    `leagues.restore_deleted` (our staff put a deleted league back),
--    `leagues.purge_deleted` (the nightly timer erased it) and
--    `leagues.erasure_ended_restore_window` (an owner's erasure ended the 30 days, 5
--    below; its account is the entry's actor, T-630), each written in the same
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
-- 5. `erase_account()` (0035's) refuses only an owner of a league that is not deleted;
--    erasing the owner of a deleted league ends that league's 30 days (S-150), and first
--    writes a platform log entry, leagues.erasure_ended_restore_window, with the real
--    time it was deleted (T-630).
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
  action in (
    'leagues.remove_draft',
    'leagues.restore_deleted',
    'leagues.purge_deleted',
    'leagues.erasure_ended_restore_window'
  )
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


-- 5. Erasing the account of an owner whose league is deleted (S-150) --------------------------
--
-- 0035's erase_account, with one change: it refuses, changing nothing, only while the
-- account owns a league that is not deleted (O-11). A league it owns that is deleted no
-- longer stops it (the person's right to erase comes first): that league's 30 days end
-- in the same transaction (its deleted_at is moved back to 30 days ago, or left when it
-- is older), so our staff can no longer restore it and the next nightly purge erases it.
-- Everything else is as 0035 made it.

create or replace function public.erase_account() returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid;
  link text;
  address text;
  going uuid[];
  linked record;
begin
  perform public.require_view_of_every_league();
  me := public.current_account_id();
  if me is null then
    raise exception 'no account is set for this transaction'
      using errcode = 'insufficient_privilege';
  end if;
  select a.sign_in_id, a.email into link, address from public.accounts a where a.id = me for update;
  if not found then
    raise exception 'the account set for this transaction does not exist'
      using errcode = 'foreign_key_violation';
  end if;
  -- Every league it owns, locked first, so a restore by our staff either committed
  -- before (and is seen below) or waits for this transaction (S-150).
  perform 1 from public.leagues l where l.owner_account_id = me order by l.id for update;
  -- A league it owns that is not deleted would have no one to run it (O-11).
  if exists (
    select 1 from public.leagues l where l.owner_account_id = me and l.deleted_at is null
  ) then
    return 'owns-a-league';
  end if;
  -- A league it owns that is deleted does not stop the erasure (S-150): its 30 days end
  -- now, so our staff can no longer put it back (restore_deleted_league answers
  -- 'too-late') and the next nightly purge erases it whole. Before its deleted_at moves,
  -- the platform log keeps the real time it was deleted and that this account's erasure
  -- ended the 30 days: the account's id only, which stays as an emptied row (T-630).
  -- A league already past its 30 days is not moved, so it gets no entry.
  insert into platform.activity_log
    (action, removed_league_id, league_slug, league_name, actor_account_id, details)
  select
    'leagues.erasure_ended_restore_window', l.id, l.slug, l.name, me,
    jsonb_build_object('deletedAt', l.deleted_at, 'erasedAccountId', me)
  from public.leagues l
  where l.owner_account_id = me
    and l.deleted_at is not null
    and l.deleted_at > now() - interval '30 days'
  order by l.id;
  update public.leagues l
  set deleted_at = least(l.deleted_at, now() - interval '30 days')
  where l.owner_account_id = me and l.deleted_at is not null;

  select coalesce(array_agg(mine.profile_id), '{}') into going
  from public.profile_access mine
  where mine.account_id = me
    and not exists (
      select 1 from public.profile_access other
      where other.profile_id = mine.profile_id and other.account_id <> me
    );
  -- Each league's person first, in its own league (T-529).
  for linked in
    select p.league_id, p.id from public.people p
    where p.profile_id = any (going)
    order by p.league_id, p.id
  loop
    perform public.empty_person_in_place(linked.league_id, linked.id);
  end loop;

  delete from public.profile_access pa where pa.account_id = me;
  delete from public.profiles pr where pr.id = any (going);

  -- A grant made by a transaction that began after this one is dated later than
  -- now(); it still ends no earlier than it began (role_grants_revoked_after_granted).
  update public.role_grants g
  set revoked_at = greatest(now(), g.created_at), revoked_by_account_id = me
  where g.account_id = me and g.revoked_at is null;
  delete from public.game_assignments ga where ga.account_id = me;
  delete from public.scoring_sessions ss where ss.account_id = me;

  if link is not null then
    delete from sign_in.sessions s where s.user_id = link;
    delete from sign_in.devices d where d.user_id = link;
    delete from sign_in.users u where u.user_id = link;
    delete from sign_in.proofs p where p.user_id = link;
  end if;
  delete from sign_in.codes c where lower(c.email) = lower(address);
  delete from sign_in.proofs p where lower(p.email) = lower(address);
  -- The address's own counts, and a known device's: 'known-device <id> <address>'.
  delete from sign_in.code_requests r
  where r.scope = 'email'
    and (lower(r.subject) = lower(address)
      or (left(r.subject, 13) = 'known-device '
        and right(lower(r.subject), length(address) + 1) = ' ' || lower(address)));
  delete from sign_in.guesses g
  where g.scope = 'email'
    and (lower(g.subject) = lower(address)
      or (left(g.subject, 13) = 'known-device '
        and right(lower(g.subject), length(address) + 1) = ' ' || lower(address)));
  delete from sign_in.guess_locks l
  where l.scope = 'email'
    and (lower(l.subject) = lower(address)
      or (left(l.subject, 13) = 'known-device '
        and right(lower(l.subject), length(address) + 1) = ' ' || lower(address)));

  -- Invitations to the address never accepted, in every league (T-529).
  update public.invitations i
  set email = i.id::text || '@erased.invalid',
      cancelled_at = coalesce(i.cancelled_at, now())
  where i.accepted_by_account_id is null
    and lower(i.email) = lower(address);

  update public.accounts a
  set email = me::text || '@erased.invalid',
      display_name = null,
      phone = null,
      last_seen_at = null,
      sign_in_id = null
  where a.id = me;
  -- After the account row, which check_invitation_email_fixed reads.
  update public.invitations i
  set email = me::text || '@erased.invalid'
  where i.accepted_by_account_id = me;
  return 'erased';
end
$$;

comment on function public.erase_account() is
  'Erases the account set for this transaction, at its own request: the row emptied in place, its profiles, grants, game assignments, scoring sessions and sign-in rows gone, each league''s person linked to a profile that goes emptied in place (0035), its invitations'' email emptied; refused while it owns a league that is not deleted, and a deleted league it owns has its 30 days ended, with a platform log entry keeping when it was deleted (record 052, T-52, T-220, T-529, S-150, T-630).';

select migration_log.revoke_hosted_api_roles();
