-- 0042: handing a league over to another admin, who must accept (step 2.133 part 3, O-7,
-- T-706 to T-712, S-185 to S-187).
--
-- The owner stays `leagues.owner_account_id`, one column that is never empty: a league
-- has exactly one owner at every moment by construction (O-7). What this adds is the
-- owner's open offer, held on the league row itself, so a league has at most one:
--
-- 1. Three columns: whom it is offered to, when, and whether the owner stays an admin
--    once it is accepted (S-185: they choose on the offer; staying is the default). All
--    three are set together or all empty, and never offered to the owner themself.
-- 2. A trigger: the owner changes only to the account the open offer names, the same
--    update clearing the offer, and only while that account holds an admin grant over
--    the whole league in force (T-707). No other update, of any login, can move the
--    owner; a staff transfer (O-8) will need its own way when it is built.
--
-- 3. A function that locks account rows first (T-719): the signed-in account's and the
--    league owner's, `for key share` in id order, as erase_account locks an account row
--    before the leagues it owns.
--
-- Every command about the offer (core's access.offer_ownership,
-- access.withdraw_ownership_offer, access.accept_ownership, access.decline_ownership and
-- access.leave_league) takes its locks in one order, erase_account's (T-719): the account
-- rows first (lock_ownership_accounts), then the league row (`for no key update`, T-403),
-- so two of them on one league run one after the other and each reads what the one
-- before it left (T-708), and none can wait in turn on an erasure that waits on it.
-- app_user already updates its own league (0005), within the league fence.
--
-- Safe to run twice: columns are added only if missing, constraints and the trigger are
-- replaced, the functions are replaced. Nothing is dropped or renamed (T-183).

-- 1. The open offer ---------------------------------------------------------------------------

alter table public.leagues
  add column if not exists ownership_offered_to_account_id uuid references public.accounts (id);
alter table public.leagues add column if not exists ownership_offered_at timestamptz;
alter table public.leagues add column if not exists ownership_offer_owner_stays_admin boolean;

alter table public.leagues drop constraint if exists leagues_ownership_offer_whole;
alter table public.leagues add constraint leagues_ownership_offer_whole check (
  (ownership_offered_to_account_id is null) = (ownership_offered_at is null)
  and (ownership_offered_to_account_id is null) = (ownership_offer_owner_stays_admin is null)
);

alter table public.leagues drop constraint if exists leagues_ownership_offer_not_to_owner;
alter table public.leagues add constraint leagues_ownership_offer_not_to_owner check (
  ownership_offered_to_account_id is distinct from owner_account_id
);

comment on column public.leagues.ownership_offered_to_account_id is
  'The admin the owner offered the league to (O-7, step 2.133), while the offer is open; empty otherwise.';
comment on column public.leagues.ownership_offered_at is
  'When the open ownership offer was made (the database''s clock); empty with no offer.';
comment on column public.leagues.ownership_offer_owner_stays_admin is
  'Whether the owner stays an admin once the offer is accepted (S-185); empty with no offer.';

-- 2. The owner moves only by an accepted offer ---------------------------------------------

create or replace function public.owner_moves_only_by_accepted_offer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_account_id is not distinct from old.owner_account_id then
    return new;
  end if;
  if old.ownership_offered_to_account_id is distinct from new.owner_account_id
    or new.ownership_offered_to_account_id is not null
    or not exists (
      select 1 from public.role_grants g
      where g.league_id = new.id
        and g.account_id = new.owner_account_id
        and g.role = 'admin'
        and g.scope_type = 'league'
        and g.revoked_at is null
    )
  then
    raise exception 'a league''s owner changes only to the admin its open offer names'
      using errcode = 'check_violation', constraint = 'leagues_owner_moves_by_accepted_offer';
  end if;
  return new;
end;
$$;

comment on function public.owner_moves_only_by_accepted_offer() is
  'The owner changes only to the league-wide admin the open offer names, the same update clearing it (O-7, T-707).';

drop trigger if exists leagues_owner_moves_by_accepted_offer on public.leagues;
create trigger leagues_owner_moves_by_accepted_offer
  before update of owner_account_id on public.leagues
  for each row execute function public.owner_moves_only_by_accepted_offer();

-- 3. Account rows first, then the league (T-719) ---------------------------------------------

-- The first lock every command about the offer takes: the row of the account the
-- transaction set and the row of the owner of the league it set, `for key share`, in id
-- order, until the transaction ends. erase_account locks its account's row `for update`
-- before any league row, so an erasure of either account waits for this transaction, or
-- this one for it, never each for the other. A definer only because the account fence
-- (accounts_own_account) hides the owner's row from everyone else: it reads the owner
-- of the transaction's own league only, which that league's readers see already, and
-- answers it, or nothing with no league or account set, no such league, or a row missing.
-- The caller locks the league row next and checks its owner is still the one answered.
create or replace function public.lock_ownership_accounts()
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid := public.current_account_id();
  here uuid := public.current_league_id();
  owner uuid;
  locked integer;
begin
  -- Refuses where its owner is fenced, rather than finding no owner and answering nothing.
  perform public.require_view_of_every_league();
  if me is null or here is null then
    return null;
  end if;
  select l.owner_account_id into owner
  from public.leagues l
  where l.id = here and l.deleted_at is null;
  if owner is null then
    return null;
  end if;
  select count(*) into locked
  from (
    select a.id from public.accounts a
    where a.id = me or a.id = owner
    order by a.id
    for key share
  ) rows_locked;
  if locked <> (case when me = owner then 1 else 2 end) then
    return null;
  end if;
  return owner;
end;
$$;

comment on function public.lock_ownership_accounts() is
  'Locks the signed-in account''s row and its league owner''s, for key share in id order, before the league row (T-719); answers the owner.';

revoke all on function public.lock_ownership_accounts() from public;
grant execute on function public.lock_ownership_accounts() to app_user;
