-- 0041 (after step 2.209 part 2's 0040): deleting my own account (step 2.133 part 2, O-11, S-150, T-692 to T-694).
--
-- The erasure itself is erase_account (0012, as 0035 and 0039 made it): refused while the
-- account owns a league that is not deleted (O-11), a deleted league it owns has its 30
-- days ended (S-150, T-630). This adds the two things the account page needs around it.
--
-- 1. `public.my_owned_leagues()`: for the account set for the transaction only, every
--    league it owns that is not deleted (they refuse the erasure, and the page names
--    them) and every deleted one whose 30 days are still running by the database's
--    clock (the erasure ends them, and the page names them before the person confirms).
--    A deleted league already past its 30 days is left out: it can no longer be put back
--    whatever the person does. As my_leagues (0018): SECURITY DEFINER, no argument,
--    answers only for current_account_id(), nothing with no account set.
-- 2. An erased account never becomes a league's owner (T-693). Handing a league over
--    (O-7) and erasing the account it is handed to can meet: erase_account locks the
--    account's row first (FOR UPDATE), and changing a league's owner reads that row
--    (FOR KEY SHARE, as the foreign key does), so one waits for the other. A hand-over
--    that committed first is seen by the erasure, which refuses ('owns-a-league'); an
--    erasure that committed first is seen here, and the change of owner is refused with
--    check_violation, changing nothing.
-- 3. The sign-in service's user is queued for removal in the erasure's own transaction
--    (T-695): sign_in.users_to_remove, ids only, claimed and settled by the worker.
-- 4. erase_account (0039's) queues that removal and a league-wide cache.clear for every
--    league the person appeared in (T-696).
-- 5. While a removal waits, the sign-in service may still accept the old password: so
--    account_for_sign_in (0012's) refuses a sign-in user waiting in sign_in.users_to_remove
--    ('account_deleted'), and nothing is made (T-699). The worker's claim says whether a
--    live account is still linked to the user; if one is, it is not removed (T-699). The
--    wait's doubling stops growing at the fifth attempt (T-700), and the worker can count
--    the rows waiting while it cannot remove them (T-702).
--
-- Safe to run twice: functions and the trigger are replaced, grants repeat. Nothing is
-- dropped or renamed (T-183).

-- 1. The leagues an erasure would be refused by, or would end the 30 days of -------------

create or replace function public.my_owned_leagues()
returns table (
  league_id uuid,
  slug text,
  name text,
  deleted boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
declare
  me uuid;
begin
  perform public.require_view_of_every_league();
  me := public.current_account_id();
  if me is null then
    return;
  end if;
  return query
  select l.id, l.slug, l.name, l.deleted_at is not null
  from public.leagues l
  where l.owner_account_id = me
    and (l.deleted_at is null or l.deleted_at > now() - interval '30 days')
  order by l.name, l.id;
end
$$;

comment on function public.my_owned_leagues() is
  'The leagues the account set for this transaction owns: those not deleted (they refuse erase_account, O-11) and those deleted whose 30 days are still running (erase_account ends them, S-150); id, short name, name, deleted (step 2.133).';

revoke all on function public.my_owned_leagues() from public;
grant execute on function public.my_owned_leagues() to app_user;

-- 2. An erased account never becomes an owner (T-693) ---------------------------------------

create or replace function public.check_owner_not_erased() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  erased boolean;
begin
  if tg_op = 'UPDATE' and new.owner_account_id is not distinct from old.owner_account_id then
    return new;
  end if;
  -- Waits for an erasure of that account that has not committed yet (it holds the row
  -- FOR UPDATE), then reads the row as it committed.
  select a.email = a.id::text || '@erased.invalid' into erased
  from public.accounts a
  where a.id = new.owner_account_id
  for key share;
  if erased then
    raise exception 'an erased account cannot own a league'
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

comment on function public.check_owner_not_erased() is
  'Refuses a league whose new owner is an erased account (step 2.133, T-693), after waiting for an erasure of that account in progress.';

revoke all on function public.check_owner_not_erased() from public;

drop trigger if exists leagues_owner_not_erased on public.leagues;
create trigger leagues_owner_not_erased
  before insert or update of owner_account_id on public.leagues
  for each row execute function public.check_owner_not_erased();

-- Supabase's API roles get none of it.
-- 3. The sign-in user removed after the erasure (T-695) -----------------------------------
--
-- erase_account queues the sign-in service's user in its own transaction (an outbox):
-- sign_in.users_to_remove holds the user's id only, never an address. The web asks the
-- service at once; whatever that comes to, the worker claims each due row
-- (claim_sign_in_removals), asks the service, and settles it (settle_sign_in_removal):
-- removed or already gone deletes the row; anything else tries again later, as the queue
-- does (pg-boss's 120 s doubling, at most 2400 s), with a fixed code only.

create table if not exists sign_in.users_to_remove (
  id uuid primary key default public.uuid_v7(),
  user_id text not null,
  attempts integer not null default 0 check (attempts >= 0),
  run_after timestamptz not null default now(),
  last_error text check (last_error is null or last_error ~ '^[a-z_]{1,60}$'),
  created_at timestamptz not null default now()
);
revoke all on table sign_in.users_to_remove from public;
-- As every table of the sign-in store (record 052): forced, one policy for its role only;
-- only the definers below, as their owner, reach it.
alter table sign_in.users_to_remove enable row level security;
alter table sign_in.users_to_remove force row level security;
drop policy if exists users_to_remove_store_only on sign_in.users_to_remove;
create policy users_to_remove_store_only on sign_in.users_to_remove
  to sign_in_store using (true) with check (true);

create or replace function public.claim_sign_in_removals(how_many integer, lease_seconds integer)
returns table (removal_id uuid, user_id text, attempt integer, linked boolean)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  return query
  with due as (
    select r.id from sign_in.users_to_remove r
    where r.run_after <= now()
    order by r.run_after, r.id
    limit greatest(1, least(how_many, 100))
    for update skip locked
  )
  update sign_in.users_to_remove r
  set attempts = r.attempts + 1,
      run_after = now() + make_interval(secs => greatest(30, least(lease_seconds, 3600)))
  from due
  where r.id = due.id
  returning r.id, r.user_id, r.attempts,
    exists (select 1 from public.accounts a where a.sign_in_id = r.user_id);
end
$$;

comment on function public.claim_sign_in_removals(integer, integer) is
  'The worker takes the due sign-in users to remove (T-695): each one''s run_after moves past the lease so a second worker skips it; ids only, and whether a live account is still linked to the user (then it is not removed, T-699).';
revoke all on function public.claim_sign_in_removals(integer, integer) from public;
grant execute on function public.claim_sign_in_removals(integer, integer) to app_user;

create or replace function public.settle_sign_in_removal(removal uuid, removed boolean, error_code text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if removed then
    delete from sign_in.users_to_remove r where r.id = removal;
    return;
  end if;
  update sign_in.users_to_remove r
  set run_after = now() + make_interval(
        secs => least(2400, 120 * power(2, least(greatest(r.attempts - 1, 0), 5))::integer)),
      last_error = case when error_code ~ '^[a-z_]{1,60}$' then error_code else 'not_removed' end
  where r.id = removal;
end
$$;

comment on function public.settle_sign_in_removal(uuid, boolean, text) is
  'The worker settles one sign-in user to remove (T-695): removed or already gone deletes the row; otherwise it is tried again after 120 s doubling, at most 2400 s, with a fixed code.';
revoke all on function public.settle_sign_in_removal(uuid, boolean, text) from public;
grant execute on function public.settle_sign_in_removal(uuid, boolean, text) to app_user;

-- How many removals wait, due or not: the worker logs it each round while it cannot
-- remove them, its sign-in settings missing (T-702). A count only.
create or replace function public.sign_in_removals_waiting()
returns integer
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select count(*)::integer from sign_in.users_to_remove
$$;

comment on function public.sign_in_removals_waiting() is
  'How many sign-in users erasures queued wait to be removed (T-702): a count only, for the worker''s log.';
revoke all on function public.sign_in_removals_waiting() from public;
grant execute on function public.sign_in_removals_waiting() to app_user;


-- 4. erase_account: 0039's, queuing the removal and the pages' clearing (T-695, T-696) ---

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
  -- Each league the person appeared in has its public pages cleared after commit (T-696):
  -- the league-wide cache.clear its pages use (clear-page-cache.ts), ids none (T-131).
  insert into public.jobs (league_id, type, ids)
  select distinct p.league_id, 'cache.clear', '{}'::jsonb
  from public.people p
  where p.profile_id = any (going);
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
  -- The sign-in service's user is removed after commit (T-695): its id only, no address,
  -- committed with the erasure or not at all; the worker asks until the service answers.
  if link is not null then
    insert into sign_in.users_to_remove (user_id) values (link);
  end if;
  return 'erased';
end
$$;

comment on function public.erase_account() is
  'Erases the account set for this transaction, at its own request: the row emptied in place, its profiles, grants, game assignments, scoring sessions and sign-in rows gone, each league''s person linked to a profile that goes emptied in place (0035), its invitations'' email emptied; refused while it owns a league that is not deleted, and a deleted league it owns has its 30 days ended, with a platform log entry keeping when it was deleted (record 052, T-52, T-220, T-529, S-150, T-630); the sign-in user queued for removal and every league the person appeared in queued a cache.clear, in the same transaction (T-695, T-696).';

-- 5. account_for_sign_in: 0012's, refusing a sign-in user waiting to be removed (T-699) ---
--
-- erase_account cleared the account's sign_in_id and queued the user; until the worker
-- has removed it, the service may still accept the old password. Without this, the
-- address (no account has it now) would make a new account linked to the same user,
-- which the worker would then remove, leaving a live row with the address.

create or replace function public.account_for_sign_in(given_sign_in_id text, given_email text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  found_id uuid;
  found_link text;
begin
  perform public.require_view_of_every_league();
  if given_sign_in_id is null or given_email is null then
    raise exception 'a sign-in id and an email are both needed'
      using errcode = 'null_value_not_allowed';
  end if;
  -- Erased accounts keep a placeholder address on the reserved .invalid domain
  -- (record 007); no mailbox there can be proved, so none may be signed in to.
  if lower(given_email) like '%.invalid' then
    raise exception 'an address on the .invalid domain cannot sign in'
      using errcode = 'check_violation', constraint = 'accounts_email_format';
  end if;
  -- A sign-in user whose account was erased, waiting to be removed (T-699).
  if exists (select 1 from sign_in.users_to_remove r where r.user_id = given_sign_in_id) then
    raise exception 'this sign-in user''s account was deleted'
      using errcode = 'check_violation', constraint = 'account_deleted';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('account_email:' || lower(given_email), 0));

  select a.id into found_id from public.accounts a where a.sign_in_id = given_sign_in_id;
  if found then
    return found_id;
  end if;

  select a.id, a.sign_in_id into found_id, found_link
  from public.accounts a where lower(a.email) = lower(given_email);
  if found then
    if found_link is not null then
      raise exception 'the account for this address belongs to another sign-in user'
        using errcode = 'unique_violation', constraint = 'accounts_sign_in_id_key',
              hint = 'The sign-in service made this person again; link the account by hand (record 052).';
    end if;
    update public.accounts set sign_in_id = given_sign_in_id where id = found_id;
    return found_id;
  end if;

  insert into public.accounts (email, sign_in_id)
  values (given_email, given_sign_in_id)
  returning id into found_id;
  return found_id;
end
$$;

comment on function public.account_for_sign_in(text, text) is
  'The account for a sign-in user whose mailbox the sign-in service has proved: linked, found by email and linked, or made (record 052). Never says which (T-68). Refuses a sign-in user whose account was erased and who waits to be removed (account_deleted, T-699).';

select migration_log.revoke_hosted_api_roles();
