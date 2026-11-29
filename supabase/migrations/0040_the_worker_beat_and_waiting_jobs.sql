-- 0040: the worker's beat and the jobs waiting, for the website's health answer (step
-- 2.209 part 2, record 053, T-142, T-680 to T-684).
--
-- One outside check of the website's health answer covers both programs: the answer
-- carries when the worker last beat, how many jobs wait and how long the oldest has
-- waited. Counting jobs across leagues needs the owner, which sees every league, so it is
-- an owner-run function that returns three figures and nothing of any league or person.
--
-- The worker wrote no beat to the database before this file (its beat lived in its own
-- memory, for its own health check). The smallest beat: one row in a schema of its own,
-- closed to everyone, moved forward by public.record_worker_beat(), which writes at most
-- once in 15 seconds however often it is called.

create schema worker_watch;
revoke all on schema worker_watch from public;

comment on schema worker_watch is
  'The worker''s beat (step 2.209 part 2). Only the tables'' owner reads it; the app may only move the beat through public.record_worker_beat and read it through public.worker_health_figures.';

create table worker_watch.beat (
  -- One row only: the key can only be true.
  only_row boolean primary key default true,
  -- When the worker last told the database it was alive; null until it first has.
  beat_at timestamptz,
  constraint beat_one_row check (only_row)
);

comment on table worker_watch.beat is
  'One row: when the worker last beat (step 2.209 part 2). No league, no person.';

insert into worker_watch.beat (only_row, beat_at) values (true, null);

revoke all on table worker_watch.beat from public;

-- The worker's beat: moves the one row to now, unless it moved less than 15 seconds ago.
-- Only a transaction with no league and no account set may call it: the worker's own.
create or replace function public.record_worker_beat()
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if public.current_league_id() is not null or public.current_account_id() is not null then
    raise exception 'record_worker_beat is for the worker: a transaction with a league or an account set may not beat'
      using errcode = 'insufficient_privilege';
  end if;
  update worker_watch.beat b
  set beat_at = now()
  where b.only_row and (b.beat_at is null or b.beat_at <= now() - interval '15 seconds');
end
$$;

comment on function public.record_worker_beat() is
  'The worker''s beat (step 2.209 part 2): moves worker_watch.beat to now at most once in 15 seconds; refuses a transaction with a league or account set; returns nothing.';

-- The health answer's three figures, as the owner, which sees every league: the last
-- beat (and its age by the database's own clock, the clock that wrote it), the number of
-- waiting jobs that are due, and the age of the oldest of them in whole seconds. Counts
-- and times only: no id, type, league or person of any job.
create or replace function public.worker_health_figures()
returns table (
  last_beat_at timestamptz,
  seconds_since_beat integer,
  waiting_jobs integer,
  oldest_waiting_seconds integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform public.require_view_of_every_league();
  return query
  select
    b.beat_at,
    case when b.beat_at is null then null
      else greatest(0, floor(extract(epoch from now() - b.beat_at)))::integer end,
    w.how_many::integer,
    case when w.oldest is null then null
      else greatest(0, floor(extract(epoch from now() - w.oldest)))::integer end
  from worker_watch.beat b
  cross join (
    select count(*) as how_many, min(j.run_after) as oldest
    from public.jobs j
    where j.state = 'waiting' and j.run_after <= now()
  ) w
  where b.only_row;
end
$$;

comment on function public.worker_health_figures() is
  'The health answer''s figures (step 2.209 part 2, T-142): the worker''s last beat and its age, the due waiting jobs and the oldest one''s age in seconds; counts and times only, no league or person.';

revoke all on function public.record_worker_beat() from public;
revoke all on function public.worker_health_figures() from public;
grant execute on function public.record_worker_beat() to app_user;
grant execute on function public.worker_health_figures() to app_user;

select migration_log.revoke_hosted_api_roles();
