-- 0038: the newest change the database holds (step 2.211, T-48, T-49, T-156, T-582).
--
-- A newer version of the website or the worker started before its database changes are
-- applied would serve error pages on the first request that needs a new table. Each
-- program now asks the database at start which numbered file it holds last and compares
-- it with the newest file in the supabase/migrations folder it was shipped with: a
-- database behind is refused in one sentence, one level or ahead starts (an older version
-- going back on a newer database, T-156, T-49).
--
-- The migration log stays closed to the app's login (0001): this function, run as its
-- owner, gives that one number and nothing else of the log, no name, no checksum, no
-- date. 0 when the log is empty (never true once this file is applied).
create or replace function public.newest_migration()
returns integer
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(max(a.version), 0) from migration_log.applied a
$$;

comment on function public.newest_migration() is
  'The number of the newest migration file applied here (T-48, step 2.211): that one number only, never anything else of the migration log.';

revoke all on function public.newest_migration() from public;
grant execute on function public.newest_migration() to app_user;

select migration_log.revoke_hosted_api_roles();
