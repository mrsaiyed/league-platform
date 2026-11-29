-- 0037: the bin's nightly emptying, and the purge of binned games (step 2.91, T-51,
-- T-568 to T-573).
--
-- 1. public.league_ids_for_nightly_jobs() lists every league's id, and nothing else,
--    so the worker's nightly timer can queue one bin.empty job per league (T-63, T7 §2).
--    The tables' owner's: it reads past the league fence, so it answers ids only, in a
--    fixed order, never a name or a status (T-569). The app's login may call it.
-- 2. public.purge_binned_games(cutoff) removes for good, in the league set for the
--    transaction only, the standings adjustments and then the games that have been in
--    the bin for longer than the bin keeps things (30 days, binKeepDays, T-51) and went
--    there at or before `cutoff` (T-570). The app has no DELETE on games or on
--    adjustments (0009, 0010), so the purge reaches them only through this. Never a
--    final or forfeited game (S-7: a decided game is corrected, not deleted), and never
--    a game history points at: one with plays, corrections, player lines, an
--    adjustment or a roster entry added at it. What is the game's own goes with it: its
--    scorekeepers, its scoring session and its live state. An adjustment goes with the
--    other half of its pair only (T-307), both old enough.
-- 3. sign_in_store may delete a session (sessions.tidy, T-572): an ended session goes,
--    with its renewing tokens (on delete cascade, 0012).
--
-- Safe to run twice: functions are replaced, grants repeat. Nothing is dropped or renamed.

create or replace function public.league_ids_for_nightly_jobs()
returns setof uuid
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select l.id from public.leagues l order by l.id
$$;

comment on function public.league_ids_for_nightly_jobs() is
  'Every league''s id, nothing else, for the worker''s nightly timer (one bin.empty job per league, 0037, T-569).';

revoke all on function public.league_ids_for_nightly_jobs() from public;
grant execute on function public.league_ids_for_nightly_jobs() to app_user;

create or replace function public.purge_binned_games(cutoff timestamptz)
returns table (adjustments integer, games integer)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  league uuid := public.current_league_id();
  -- Never sooner than the bin's 30 days by the database's own clock, whatever the
  -- caller's cutoff says, so a cutoff in the future removes nothing early.
  upto timestamptz;
  adjustment_count integer := 0;
  game_count integer := 0;
  going uuid[];
begin
  if league is null or cutoff is null then
    return query select 0, 0;
    return;
  end if;
  upto := least(cutoff, now() - interval '30 days');

  with gone as (
    delete from public.standings_adjustments s
    where s.league_id = league and s.deleted_at <= upto
      and (s.paired_with is null or exists (
        select 1 from public.standings_adjustments p
        where p.league_id = league and p.id = s.paired_with and p.deleted_at <= upto))
      and not exists (
        select 1 from public.standings_adjustments o
        where o.league_id = league and o.paired_with = s.id
          and (o.deleted_at is null or o.deleted_at > upto))
    returning s.id
  )
  select count(*) into adjustment_count from gone;

  select coalesce(array_agg(g.id), '{}') into going
  from public.games g
  where g.league_id = league and g.deleted_at <= upto
    and g.status not in ('final', 'forfeit')
    and g.finalized_at is null
    and not exists (select 1 from public.game_events e
      where e.league_id = league and e.game_id = g.id)
    and not exists (select 1 from public.game_corrections c
      where c.league_id = league and c.game_id = g.id)
    and not exists (select 1 from public.player_game_stats p
      where p.league_id = league and p.game_id = g.id)
    and not exists (select 1 from public.standings_adjustments s
      where s.league_id = league and s.game_id = g.id)
    and not exists (select 1 from public.roster_entries r
      where r.league_id = league and r.added_at_game_id = g.id);

  delete from public.game_assignments a
  where a.league_id = league and a.game_id = any(going);
  delete from public.scoring_sessions s
  where s.league_id = league and s.game_id = any(going);
  delete from public.game_states s
  where s.league_id = league and s.game_id = any(going);
  with gone as (
    delete from public.games g
    where g.league_id = league and g.id = any(going)
    returning g.id
  )
  select count(*) into game_count from gone;

  return query select adjustment_count, game_count;
end
$$;

comment on function public.purge_binned_games(timestamptz) is
  'Removes for good the league''s binned standings adjustments and never-decided games older than the bin''s 30 days and the cutoff, never one history points at (0037, T-570).';

revoke all on function public.purge_binned_games(timestamptz) from public;
grant execute on function public.purge_binned_games(timestamptz) to app_user;

grant delete on sign_in.sessions to sign_in_store;
