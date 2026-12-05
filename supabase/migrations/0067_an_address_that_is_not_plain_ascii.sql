-- 0067: an address that is not plain ASCII can have an account (step 2.218; record 055,
-- T4 §3, T-68, T-987).
--
-- Addresses were compared with the database's lower(), which, under a collation that
-- knows Unicode (the in-process database's C.UTF-8, a hosted database's en_US.UTF-8),
-- folds some other characters into ASCII: the Kelvin sign (U+212A) into k. Two different
-- mailboxes could then meet in one account, so the web app refused every address that
-- was not plain ASCII (record 055). From here addresses are compared lower-cased A to Z
-- only, `lower(... collate "C")`, which no collation of the database changes: an address
-- that differs from another in any character but A to Z capitals is another mailbox, and
-- gets an account of its own. A plain ASCII address compares exactly as before.
--
-- 1. `accounts_email_key`, one account per address, compares the same way (0003's
--    folded every Unicode capital, so it would refuse the second of two such mailboxes).
--    It is never less strict for a plain ASCII address. The index keeps its name: it is
--    dropped and made again in this one transaction (T-183 allows DROP INDEX), so the
--    refusal of a second account still names `accounts_email_key`.
-- 2. `account_for_sign_in` (0041's) finds an unlinked account, and takes the address's
--    lock, by the same comparison: it never links an account whose address only a
--    Unicode lower() makes the same. The .invalid refusal keeps the wider lower(): it can
--    only refuse more.
--
-- Made once: an index is replaced under its own name and two functions are replaced.
-- Nothing is renamed (T-183).

-- 1. One account per address, A to Z capitals ignored ------------------------------------

drop index public.accounts_email_key;
create unique index accounts_email_key on public.accounts (lower(email collate "C"));

-- 2. account_for_sign_in: 0041's, comparing addresses A to Z only -------------------------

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
  -- A to Z lower-cased only (collate "C"), as accounts_email_key: no other character is
  -- folded into ASCII, so two mailboxes never meet in one account (step 2.218).
  perform pg_advisory_xact_lock(
    hashtextextended('account_email:' || lower(given_email collate "C"), 0)
  );

  select a.id into found_id from public.accounts a where a.sign_in_id = given_sign_in_id;
  if found then
    return found_id;
  end if;

  select a.id, a.sign_in_id into found_id, found_link
  from public.accounts a where lower(a.email collate "C") = lower(given_email collate "C");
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
  'The account for a sign-in user whose mailbox the sign-in service has proved: linked, found by email and linked, or made (record 052). Never says which (T-68). Refuses a sign-in user whose account was erased and who waits to be removed (account_deleted, T-699). Addresses are compared lower-cased A to Z only, so an address that is not plain ASCII is never linked to another mailbox''s account (0067).';

-- 3. erase_account: 0049's, comparing its address A to Z only (review of step 2.218) ------
--
-- Erasing an account removes its address's sign-in codes, proofs and counts, and cancels
-- the invitations to its address never accepted. Compared with the wider lower(), an
-- account whose address only a Unicode lower() folds into another's (the Kelvin sign)
-- would remove that other mailbox's sign-in rows and cancel the invitations sent to it.
-- Compared as accounts_email_key compares, it touches its own address's only.

create or replace function public.erase_account() returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid;
  link text;
  address text;
  gone_key text;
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
  delete from sign_in.codes c where lower(c.email collate "C") = lower(address collate "C");
  delete from sign_in.proofs p where lower(p.email collate "C") = lower(address collate "C");
  -- The address's own counts, and a known device's: 'known-device <id> <address>'.
  delete from sign_in.code_requests r
  where r.scope = 'email'
    and (lower(r.subject collate "C") = lower(address collate "C")
      or (left(r.subject, 13) = 'known-device '
        and right(lower(r.subject collate "C"), length(address) + 1) = ' ' || lower(address collate "C")));
  delete from sign_in.guesses g
  where g.scope = 'email'
    and (lower(g.subject collate "C") = lower(address collate "C")
      or (left(g.subject, 13) = 'known-device '
        and right(lower(g.subject collate "C"), length(address) + 1) = ' ' || lower(address collate "C")));
  delete from sign_in.guess_locks l
  where l.scope = 'email'
    and (lower(l.subject collate "C") = lower(address collate "C")
      or (left(l.subject, 13) = 'known-device '
        and right(lower(l.subject collate "C"), length(address) + 1) = ' ' || lower(address collate "C")));

  -- The address's key (0049, step 2.137): every league's delivery rows of it stay, keyless,
  -- and so do those of the invitations this account accepted, whatever address they were
  -- sent to (accepting does not compare addresses); then its blocks go. The deliveries
  -- first: emptying a row waits for a callback that is recording on it, so the block that
  -- callback made is committed, and seen, before the delete; a callback after meets a null
  -- key and blocks nothing (record-email-outcome.ts). The key as emailAddressKey makes it:
  -- trimmed, A to Z lower-cased.
  gone_key := encode(sha256(convert_to(lower(btrim(address) collate "C"), 'UTF8')), 'hex');
  update public.email_deliveries d set address_key = null
  where d.address_key = gone_key
     or (d.address_key is not null
       and exists (
         select 1 from public.invitations i
         where i.league_id = d.league_id
           and i.id = d.invitation_id
           and i.accepted_by_account_id = me));
  delete from email_status.blocked_addresses b where b.address_key = gone_key;

  -- Invitations to the address never accepted, in every league (T-529).
  update public.invitations i
  set email = i.id::text || '@erased.invalid',
      cancelled_at = coalesce(i.cancelled_at, now())
  where i.accepted_by_account_id is null
    and lower(i.email collate "C") = lower(address collate "C");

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
  'Erases the account set for this transaction, at its own request: the row emptied in place, its profiles, grants, game assignments, scoring sessions and sign-in rows gone, each league''s person linked to a profile that goes emptied in place (0035), its invitations'' email emptied, its address compared lower-cased A to Z only (0067), its address''s key gone from the blocked addresses and every delivery row, and from the delivery rows of the invitations it accepted (0049); refused while it owns a league that is not deleted, and a deleted league it owns has its 30 days ended, with a platform log entry keeping when it was deleted (record 052, T-52, T-220, T-529, S-150, T-630); the sign-in user queued for removal and every league the person appeared in queued a cache.clear, in the same transaction (T-695, T-696).';


select migration_log.revoke_hosted_api_roles();
