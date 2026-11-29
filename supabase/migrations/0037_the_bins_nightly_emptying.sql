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
--    other half of its pair only (T-307), both old enough. The games are locked as they
--    are picked and every later delete repeats the whole condition, so a game restored,
--    scored or decided meanwhile stays (2.91 review M1). `deleted_at` is set by the
--    database's own clock wherever a row goes to the bin, so the 30 days are the
--    database's (M2). It reaches archived seasons' binned rows too (T-570).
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

  -- The games are locked as they are picked (for update), so a restore, a play or a
  -- scorekeeper added meanwhile waits for this transaction, and one that committed first
  -- is seen when the lock is taken and the game is not picked. Every delete below then
  -- repeats the whole condition, so none can reach a game that stopped meeting it.
  select coalesce(array_agg(picked.id), '{}') into going
  from (
    select g.id from public.games g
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
        where r.league_id = league and r.added_at_game_id = g.id)
    for update of g
  ) picked;

  delete from public.game_assignments a
  where a.league_id = league and a.game_id = any(going)
    and exists (select 1 from public.games k where k.id = a.game_id
      and k.league_id = league and k.deleted_at <= upto
        and k.status not in ('final', 'forfeit')
        and k.finalized_at is null
        and not exists (select 1 from public.game_events e
          where e.league_id = league and e.game_id = k.id)
        and not exists (select 1 from public.game_corrections c
          where c.league_id = league and c.game_id = k.id)
        and not exists (select 1 from public.player_game_stats p
          where p.league_id = league and p.game_id = k.id)
        and not exists (select 1 from public.standings_adjustments s
          where s.league_id = league and s.game_id = k.id)
        and not exists (select 1 from public.roster_entries r
          where r.league_id = league and r.added_at_game_id = k.id));
  delete from public.scoring_sessions z
  where z.league_id = league and z.game_id = any(going)
    and exists (select 1 from public.games k where k.id = z.game_id
      and k.league_id = league and k.deleted_at <= upto
        and k.status not in ('final', 'forfeit')
        and k.finalized_at is null
        and not exists (select 1 from public.game_events e
          where e.league_id = league and e.game_id = k.id)
        and not exists (select 1 from public.game_corrections c
          where c.league_id = league and c.game_id = k.id)
        and not exists (select 1 from public.player_game_stats p
          where p.league_id = league and p.game_id = k.id)
        and not exists (select 1 from public.standings_adjustments s
          where s.league_id = league and s.game_id = k.id)
        and not exists (select 1 from public.roster_entries r
          where r.league_id = league and r.added_at_game_id = k.id));
  delete from public.game_states z
  where z.league_id = league and z.game_id = any(going)
    and exists (select 1 from public.games k where k.id = z.game_id
      and k.league_id = league and k.deleted_at <= upto
        and k.status not in ('final', 'forfeit')
        and k.finalized_at is null
        and not exists (select 1 from public.game_events e
          where e.league_id = league and e.game_id = k.id)
        and not exists (select 1 from public.game_corrections c
          where c.league_id = league and c.game_id = k.id)
        and not exists (select 1 from public.player_game_stats p
          where p.league_id = league and p.game_id = k.id)
        and not exists (select 1 from public.standings_adjustments s
          where s.league_id = league and s.game_id = k.id)
        and not exists (select 1 from public.roster_entries r
          where r.league_id = league and r.added_at_game_id = k.id));
  with gone as (
    delete from public.games g
    where g.id = any(going)
      and g.league_id = league and g.deleted_at <= upto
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
        where r.league_id = league and r.added_at_game_id = g.id)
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
