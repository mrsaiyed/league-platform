-- 0040 (to be 0041 at landing, after step 2.209's 0040): deleting my own account (step 2.133 part 2, O-11, S-150, T-692 to T-694).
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
select migration_log.revoke_hosted_api_roles();
