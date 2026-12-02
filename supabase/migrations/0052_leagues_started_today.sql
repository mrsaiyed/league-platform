-- 0052: how many leagues one person started themselves in the last day (step 2.289 fix 1,
-- T-923, S-284).
--
-- "Start a league" on the account page lets a signed-in person make a draft league of
-- their own, at most a few a day (the web app's setting START_A_LEAGUE_PER_DAY). The day's
-- count is taken from the activity log, which is only ever added to (T-45): each start
-- writes one `leagues.create` entry with `startedBy` `owner`, in the new league, naming the
-- person as its actor. A league handed over, deleted or renamed since still counts; a league
-- our staff made and handed to the person does not.
--
-- 1. `public.leagues_started_today()`: takes a lock held for the rest of the transaction,
--    one per account (the account the transaction set, current_account_id), then counts
--    that account's own starts of the last 24 hours, by the database's clock. Two starts
--    at once by one person therefore count one after the other: the second waits for the
--    first to commit or roll back, then sees its entry: only at read committed, so it
--    refuses any other isolation level. It reads the activity log of every league,
--    which the league fence would hide, so it is a SECURITY DEFINER function that first
--    refuses an owner the fence still holds (require_view_of_every_league, 0005); it
--    answers one number about the caller's own account and nothing about any league or
--    any other person.
-- 2. An index on the entries of that one kind, by actor and time, so the count stays
--    small however long the log grows.
--
-- Safe to run twice: the index is made only if missing; the function is replaced.
-- Nothing is dropped or renamed (T-183).

create index if not exists activity_log_owner_starts
  on public.activity_log (actor_account_id, at desc)
  where action = 'leagues.create' and details ->> 'startedBy' = 'owner';

create or replace function public.leagues_started_today() returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid := public.current_account_id();
  started integer;
begin
  if me is null then
    raise exception 'no account is set for this transaction'
      using errcode = 'insufficient_privilege';
  end if;
  -- The count reads every league's log: under an owner the fence still held it would
  -- see only the new league's, count 0 and let every start through.
  perform public.require_view_of_every_league();
  -- The lock-then-count is right only at read committed: there the count after the
  -- lock sees the first start's committed entry; a snapshot taken earlier would not.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'leagues_started_today needs read committed, not %',
      current_setting('transaction_isolation')
      using errcode = 'invalid_transaction_state';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('leagues.start:' || me::text, 0));
  select count(*)::integer into started
  from public.activity_log l
  where l.actor_account_id = me
    and l.action = 'leagues.create'
    and l.details ->> 'startedBy' = 'owner'
    and l.at > now() - interval '24 hours';
  return started;
end
$$;

comment on function public.leagues_started_today() is
  'Holds the starting lock of the account set for this transaction, then counts the leagues it started itself in the last 24 hours (step 2.289, T-923).';

revoke all on function public.leagues_started_today() from public;
grant execute on function public.leagues_started_today() to app_user;

select migration_log.revoke_hosted_api_roles();
