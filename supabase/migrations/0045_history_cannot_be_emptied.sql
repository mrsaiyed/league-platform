-- 0045: history that cannot be emptied (step 2.231 part 1, data audit finding D-L1;
-- T-45, T-220, T-800).
--
-- The eight history tables refuse a change or a removal row by row
-- (refuse_history_change, 0002), but TRUNCATE fires no row trigger, so the tables' owner
-- (the role that runs migrations) could empty one in a single statement. The app's role
-- never holds TRUNCATE (0005); this closes the owner's way too.
--
-- 1. `public.refuse_history_truncate()`: a statement trigger function that refuses every
--    TRUNCATE, whoever sends it, with the code of a power not held (42501), as a revoked
--    TRUNCATE answers.
--
-- 2. One BEFORE TRUNCATE trigger on each history table: activity_log, command_receipts,
--    support_access_log, schedule_revisions, game_corrections, game_events,
--    platform.activity_log and site_releases.
--
-- The purge (purge_league_history) is unchanged: it removes a purged league's rows with
-- DELETE, row by row, which this trigger never sees.
--
-- Its limit (T-800): a superuser or the owner can still drop or disable the trigger, or
-- the table itself; this guard stops an emptying by mistake or by a stray statement, not
-- a determined owner. The start-up fence (check-fence.ts) refuses to start when a listed
-- trigger is missing or disabled, so such a change does not go unseen.
--
-- Safe to run twice: the function and triggers are replaced. Nothing is dropped or
-- renamed (T-183).

create or replace function public.refuse_history_truncate() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception '% is history: it is never emptied (truncate)', tg_table_name
    using errcode = 'insufficient_privilege';
end
$$;

comment on function public.refuse_history_truncate() is
  'BEFORE TRUNCATE on history tables (T-45, T-800): refuses emptying one, whoever asks; the purge removes rows one by one (T-220).';

create or replace trigger activity_log_never_emptied before truncate on public.activity_log
  for each statement execute function public.refuse_history_truncate();
create or replace trigger command_receipts_never_emptied before truncate on public.command_receipts
  for each statement execute function public.refuse_history_truncate();
create or replace trigger support_access_log_never_emptied before truncate on public.support_access_log
  for each statement execute function public.refuse_history_truncate();
create or replace trigger schedule_revisions_never_emptied before truncate on public.schedule_revisions
  for each statement execute function public.refuse_history_truncate();
create or replace trigger game_corrections_never_emptied before truncate on public.game_corrections
  for each statement execute function public.refuse_history_truncate();
create or replace trigger game_events_never_emptied before truncate on public.game_events
  for each statement execute function public.refuse_history_truncate();
create or replace trigger platform_activity_log_never_emptied before truncate on platform.activity_log
  for each statement execute function public.refuse_history_truncate();
create or replace trigger site_releases_never_emptied before truncate on public.site_releases
  for each statement execute function public.refuse_history_truncate();

revoke all on function public.refuse_history_truncate() from public;

-- Supabase's API roles get none of it.
select migration_log.revoke_hosted_api_roles();

-- 3. The fence's loose ends (data audit D-L10, D-L11; T-221, T-802) ---------------------
--
-- `public.access_list_names(scope_league)`: the Admins page's names, as the one without
-- an argument (0012), but the caller names the league its scope holds and the function
-- refuses (42501) unless it is the league set for the transaction. A scope and a
-- transaction that disagree are a fault, never an answer for the other league. The one
-- without an argument stays for the version running while this one is released (T-49).
create or replace function public.access_list_names(scope_league uuid)
returns table (account_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if scope_league is null or scope_league is distinct from public.current_league_id() then
    raise exception 'the names asked for are not of the league set for this transaction'
      using errcode = 'insufficient_privilege';
  end if;
  return query
    select a.id, a.display_name
    from public.accounts a
    where a.id in (
      select g.account_id from public.role_grants g
      where g.league_id = scope_league and g.revoked_at is null
      union
      select l.owner_account_id from public.leagues l
      where l.id = scope_league
    )
    order by a.id;
end
$$;

comment on function public.access_list_names(uuid) is
  'Display names on the access list of the named league, which must be the league set for this transaction (step 2.231, T-802; record 008, record 052).';

revoke all on function public.access_list_names(uuid) from public;
grant execute on function public.access_list_names(uuid) to app_user;
