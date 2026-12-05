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
-- Made once: an index is replaced under its own name and a function is replaced.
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

select migration_log.revoke_hosted_api_roles();
