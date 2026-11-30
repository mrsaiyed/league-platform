-- 0035: erasing a person on a roster (step 2.114, T-52, T-527, T-528, T-529).
--
-- Hiding and erasing are two acts (T-527). "Removed" (R-23) hides a name on public
-- pages and keeps the record. Erasing empties the league's record of the person in
-- place: the name, the name shown, the names kept from before a rename, the birth date,
-- the contact email and the link to a profile; it sets the name request to removed, so
-- every page reads the lines as a nameless player (R-17). The row stays, so the game
-- lines, the team's totals and the standings that point at it stay as they were.
--
-- 1. public.empty_person_in_place(league, person) does it, for the person and any
--    duplicate merged into them, and blanks the address of each invitation of that
--    league to their contact email that was never accepted (and cancels it); the family
--    profile that was linked goes once no person links to it and no account holds it as
--    its own (S-141); an adult account's own profile stays. The tables'
--    owner's only. The app's login reaches it through empty_person (the league set for
--    the transaction, its owner or an admin only, T-551) and the bin's purge through
--    empty_binned_person; erase_account calls it as the owner.
-- 2. An invitation never accepted may have its address replaced by its own placeholder
--    ('<invitation id>@erased.invalid'), which reaches no one (T-528). The rest of the
--    email rule (0012) is unchanged.
-- 3. erase_account no longer refuses with 'profile-in-a-league' (T-529): each league's
--    person linked to a profile that goes is emptied first, by empty_person_in_place, and the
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

-- Empties a league's record of a person in place (T-52, T-527). It answers 'erased',
-- 'already-erased' (nothing left to empty, nothing changed: T-550) or 'not-found' (the
-- league has no such person, nothing changed). The tables' owner's only: it checks no
-- role, so the app's login reaches it only through empty_person (an owner or admin of
-- the league set for the transaction, T-551), empty_binned_person (the bin's purge) or
-- erase_account. It bypasses row-level security, so every statement names its league,
-- except the profile's: a family profile linked to the person goes, with who may use
-- it, when no person of any league links to it any more and no account holds it as its
-- own (S-141); one another league's person still links to stays, the family's until the
-- family deletes it, and an adult account's own profile stays, the account's.
create or replace function public.empty_person_in_place(given_league uuid, given_person uuid)
returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  addresses text[];
  linked uuid[];
begin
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
  return 'erased';
end
$$;

comment on function public.empty_person_in_place(uuid, uuid) is
  'Erases a league''s person in place (T-52, T-527): name, names before a rename, birth date, contact email and profile link emptied, the name request set to removed, the lines kept; the league''s unaccepted invitations to their address lose it, an import that names them (their id, a whole address, or a birth date with a full name as whole words, never a full name alone) loses both (T-531, T-532), and the family profile that was linked goes once no person links to it and no account holds it as its own (S-141). Answers erased, already-erased or not-found (T-550). The tables'' owner''s only (0035).';

revoke all on function public.empty_person_in_place(uuid, uuid) from public;

-- The app's way to erase a person (people.erase_person): only for the league set for
-- the transaction, and only when the account set for it is that league's owner or one
-- of its admins (T-551), so a later route that slipped past the command's own check
-- still cannot erase. Refuses otherwise, changing nothing.
create or replace function public.empty_person(given_league uuid, given_person uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid := public.current_account_id();
begin
  if me is null or not (
    exists (select 1 from public.leagues l where l.id = given_league and l.owner_account_id = me)
    or exists (
      select 1 from public.role_grants g
      where g.league_id = given_league and g.account_id = me
        and g.role = 'admin' and g.revoked_at is null
    )
  ) then
    raise exception 'only the league''s owner or an admin may erase a person'
      using errcode = 'insufficient_privilege';
  end if;
  if given_league is distinct from public.current_league_id() then
    return 'not-found';
  end if;
  return public.empty_person_in_place(given_league, given_person);
end
$$;

comment on function public.empty_person(uuid, uuid) is
  'Erases a person of the league set for the transaction (empty_person_in_place), for its owner or an admin only (T-551); refuses anyone else (0035).';

revoke all on function public.empty_person(uuid, uuid) from public;
grant execute on function public.empty_person(uuid, uuid) to app_user;

-- The bin's purge (T-51) acts for nobody, so it erases a person it keeps for their
-- history through this: only a person of the league set for the transaction who is in
-- the bin for longer than the bin keeps things (30 days, binKeepDays, T-51): one binned
-- more recently, or not binned, answers not-found, so nothing but an old binned person
-- is erased through it whoever calls it. Which of them the purge empties is its own query.
create or replace function public.empty_binned_person(given_person uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  league uuid := public.current_league_id();
begin
  if league is null or not exists (
    select 1 from public.people p
    where p.league_id = league and p.id = given_person
      and p.deleted_at <= now() - interval '30 days'
  ) then
    return 'not-found';
  end if;
  return public.empty_person_in_place(league, given_person);
end
$$;

comment on function public.empty_binned_person(uuid) is
  'Erases a binned person of the league set for the transaction, for the bin''s purge (empty_person_in_place, 0035).';

revoke all on function public.empty_binned_person(uuid) from public;
grant execute on function public.empty_binned_person(uuid) to app_user;

-- Erasing an account (T-52, T-220, record 007): only the account set for this
-- transaction, as its own request. Its row stays, emptied in place, so history keeps
-- valid links. Its profiles go: its own and those it acts for as a guardian that no
-- other account reaches; one another account still reaches stays with that account.
-- Each league's person linked to a profile that goes is emptied in place first
-- (empty_person_in_place, T-529), so the league keeps the games as a nameless line.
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
  'Erases the account set for this transaction, at its own request: the row emptied in place, its profiles, grants, game assignments, scoring sessions and sign-in rows gone, each league''s person linked to a profile that goes emptied in place (0035), its invitations'' email emptied (record 052, T-52, T-220, T-529).';
