-- 0035: erasing a person on a roster (step 2.114, T-52, T-527, T-528, T-529).
--
-- Hiding and erasing are two acts (T-527). "Removed" (R-23) hides a name on public
-- pages and keeps the record. Erasing empties the league's record of the person in
-- place: the name, the name shown, the names kept from before a rename, the birth date,
-- the contact email and the link to a profile; it sets the name request to removed, so
-- every page reads the lines as a nameless player (R-17). The row stays, so the game
-- lines, the team's totals and the standings that point at it stay as they were.
--
-- 1. public.empty_person(league, person) does it, for the person and any duplicate
--    merged into them, and blanks the address of each invitation of that league to
--    their contact email that was never accepted (and cancels it). It runs as its
--    caller (not a security definer): called by the app's login it is fenced to the
--    league set for the transaction like any query; called by erase_account it runs as
--    the tables' owner.
-- 2. An invitation never accepted may have its address replaced by its own placeholder
--    ('<invitation id>@erased.invalid'), which reaches no one (T-528). The rest of the
--    email rule (0012) is unchanged.
-- 3. erase_account no longer refuses with 'profile-in-a-league' (T-529): each league's
--    person linked to a profile that goes is emptied first, by empty_person, and the
--    invitations to the account's address that were never accepted lose it too.
--
-- Safe to run twice: functions and triggers are replaced. Nothing is dropped or renamed.

create or replace function public.check_invitation_email_fixed() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.email is not distinct from old.email then
    return new;
  end if;
  -- An invitation never accepted, its address erased (0035, T-528): the placeholder is
  -- its own and reaches no one, so this only ever loses an address.
  if old.accepted_by_account_id is null
     and new.accepted_by_account_id is null
     and new.email = old.id::text || '@erased.invalid' then
    return new;
  end if;
  if old.accepted_by_account_id is not null
     and new.email = old.accepted_by_account_id::text || '@erased.invalid'
     and pg_has_role(
       current_user,
       (select c.relowner from pg_class c where c.oid = tg_relid),
       'MEMBER'
     )
     and exists (
       select 1 from public.accounts a
       where a.id = old.accepted_by_account_id and a.email = new.email
     ) then
    return new;
  end if;
  raise exception '%.email cannot be changed', tg_table_name
    using errcode = 'restrict_violation',
          hint = 'This column is fixed once the row exists. Make a new row instead.';
end
$$;

comment on function public.check_invitation_email_fixed() is
  'BEFORE UPDATE on invitations: the email is fixed, except that an invitation never accepted may take its own placeholder (0035, T-528), and the tables'' owner may set an accepted invitation''s email to its erased accepter''s placeholder (record 052).';

-- Empties a league's record of a person in place (T-52, T-527). True if the league has
-- that person, false if not (nothing changed). Runs as its caller: the app's login sees
-- only the league set for the transaction (row-level security), so a person of another
-- league is not found.
create or replace function public.empty_person(given_league uuid, given_person uuid)
returns boolean
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  addresses text[];
begin
  select coalesce(array_agg(lower(p.contact_email)) filter (where p.contact_email is not null), '{}')
  into addresses
  from public.people p
  where p.league_id = given_league
    and (p.id = given_person or p.merged_into_id = given_person);

  perform 1 from public.people p
  where p.league_id = given_league
    and (p.id = given_person or p.merged_into_id = given_person);
  if not found then
    return false;
  end if;

  -- An import of the league that names them (an uploaded fixture file is the admin's own
  -- text, but it could) keeps its row and what it created (ids and numbers only) and
  -- loses the file's name and its report, which says only that it was cleared (T-531).
  -- Done before the person is emptied, as it reads what they held. An import names them
  -- if its file name, report or record of what it made holds their id, an address of
  -- theirs, or their birth date together with a full name of theirs (now, before a
  -- rename, or a name shown of two words or more); never a full name alone, which an
  -- unrelated person can share (T-532).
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
        select lower(coalesce(im.file_name, '') || ' ' || im.report::text || ' ' || im.created::text) as body
      ) f
      where p.league_id = given_league
        and (p.id = given_person or p.merged_into_id = given_person)
        and (
          position(p.id::text in f.body) > 0
          or position(lower(p.contact_email) in f.body) > 0
          or (
            position(p.birth_date::text in f.body) > 0
            and exists (
              select 1
              from unnest(array[
                lower(nullif(btrim(p.first_name || ' ' || p.last_name), '')),
                lower(nullif(btrim(coalesce(p.previous_first_name, '') || ' ' || coalesce(p.previous_last_name, '')), '')),
                case when btrim(p.public_name) like '% %' then lower(btrim(p.public_name)) end
              ]) as n
              where n is not null and position(n in f.body) > 0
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

  update public.invitations i
  set email = i.id::text || '@erased.invalid',
      cancelled_at = coalesce(i.cancelled_at, now())
  where i.league_id = given_league
    and i.accepted_by_account_id is null
    and lower(i.email) = any (addresses);
  return true;
end
$$;

comment on function public.empty_person(uuid, uuid) is
  'Erases a league''s person in place (T-52, T-527): name, names before a rename, birth date, contact email and profile link emptied, the name request set to removed, the lines kept; the league''s unaccepted invitations to their address lose it, and an import that names them (their id, an address, or a birth date with a full name, never a full name alone) loses both (T-531, T-532). Runs as its caller (0035).';

revoke all on function public.empty_person(uuid, uuid) from public;
grant execute on function public.empty_person(uuid, uuid) to app_user;

-- Erasing an account (T-52, T-220, record 007): only the account set for this
-- transaction, as its own request. Its row stays, emptied in place, so history keeps
-- valid links. Its profiles go: its own and those it acts for as a guardian that no
-- other account reaches; one another account still reaches stays with that account.
-- Each league's person linked to a profile that goes is emptied in place first
-- (empty_person, T-529), so the league keeps the games as a nameless line.
-- Its grants in every league end now; its game assignments and the scoring sessions
-- it holds go; the invitations it accepted keep its placeholder address instead of
-- the one they were sent to, and those to its address never accepted take their own.
-- Its rows in the sign-in store go, the address's code requests, guesses and locks
-- with them, a known device's for the address too (T-504, 0033). It refuses, changing
-- nothing, while the account owns a league (the league would have no one to run it).
-- Ending the person's user at the sign-in service is the caller's. It answers 'erased'
-- or 'owns-a-league', so a refusal leaves the transaction usable.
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
  if exists (select 1 from public.leagues l where l.owner_account_id = me) then
    return 'owns-a-league';
  end if;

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
    perform public.empty_person(linked.league_id, linked.id);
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
  'Erases the account set for this transaction, at its own request: the row emptied in place, its profiles, grants, game assignments, scoring sessions and sign-in rows gone, each league''s person linked to a profile that goes emptied in place (0035), its invitations'' email emptied (record 052, T-52, T-220, T-529).';
