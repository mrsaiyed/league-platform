// Step 2.273's Done test (the second practice run, list A): a made-up export with weeks, a
// played game the source kept with no day, and 2-pointers and minutes, transferred and the
// league published, shows the source's weeks as the season's rounds ("Week N"), the undated
// game marked "day not recorded" in the lists every public page draws from, and the
// season keeping the box-score columns the source holds (S-239). A re-run never switches
// a column back on once the season's statistics are the admin's (as T-824 for its state).
import type { PGlite } from '@electric-sql/pglite';
import { readSeasonRules } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { listPublicSchedule } from '../queries/list-public-schedule.ts';
import { listPublicSeasons } from '../queries/list-public-seasons.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
let db: DatabaseHandle;
const clock = { now: () => Date.UTC(2026, 10, 30, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** The sample, its spring game with no day played and scored (S-216). */
function exportWithUndatedGame() {
  const data = sampleExport();
  return {
    ...data,
    games: data.games.map((g) =>
      g.id === ids.g4 ? { ...g, score: { home: 4, away: 6 }, final: true, status: 'final' } : g,
    ),
  };
}

/** A draft league whose current season keeps points and fouls only. */
async function draftLeague() {
  const league = await newLeague(pglite);
  const firstId = await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  const rules = { ...readSeasonRules(null).rules, statistics: 'points-fouls' };
  await pglite.query('update seasons set rules = $2 where league_id = $1 and id = $3', [
    league.leagueId,
    JSON.stringify(rules),
    firstId,
  ]);
  const own = await one<{ slug: string; email: string }>(
    pglite,
    'select l.slug, a.email from leagues l, accounts a where l.id = $1 and a.id = $2',
    [league.leagueId, league.ownerId],
  );
  return { leagueId: league.leagueId, slug: own.slug, email: own.email };
}

const transfer = (league: { slug: string; email: string }) =>
  transferSourceExport({
    pglite,
    league: league.slug,
    actorEmail: league.email,
    data: exportWithUndatedGame(),
    dryRun: false,
    clock,
  });

const statisticsOf = async (leagueId: string, name: string) =>
  readSeasonRules(
    (
      await one<{ rules: unknown }>(
        pglite,
        'select rules from seasons where league_id = $1 and name = $2',
        [leagueId, name],
      )
    ).rules,
  ).rules.statistics;

describe('the second practice run, list A (step 2.273)', () => {
  it('shows weeks as rounds, the undated game with its mark, and the columns the source holds', async () => {
    const league = await draftLeague();
    const outcome = await transfer(league);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.refused).toEqual([]);
    await pglite.query(`update leagues set status = 'live' where id = $1`, [league.leagueId]);

    const asVisitor = <T>(work: (scope: LeagueScope) => Promise<T>) =>
      withTransaction(db, { leagueId: league.leagueId }, work);
    const seasons = await asVisitor((scope) => listPublicSeasons(scope));
    const idOf = (name: string) => seasons.find((s) => s.name === name)?.id ?? '';
    const fall = await asVisitor((scope) =>
      listPublicSchedule(scope, idOf('Fall 2025'), '2026-11-30'),
    );
    const spring = await asVisitor((scope) =>
      listPublicSchedule(scope, idOf('Spring 2026'), '2026-11-30'),
    );
    // (1) The source's weeks are the season's rounds, named "Week N", each with its games.
    expect(fall?.rounds.map((r) => [r.number, r.label, r.games.length])).toEqual([
      [1, 'Week 1', 1],
      [2, 'Week 2', 1],
    ]);
    expect(fall?.unplacedGames).toEqual([]);
    expect(spring?.rounds.map((r) => [r.number, r.label, r.games.length])).toEqual([
      [1, 'Week 1', 2],
    ]);
    // (2) The game with no day is marked in the list the schedule, home and team pages draw
    // from; the dated one is not.
    const games = spring?.rounds[0]?.games ?? [];
    expect(games.filter((g) => g.dayNotRecorded === true)).toHaveLength(1);
    expect(games.filter((g) => g.dayNotRecorded === undefined)).toHaveLength(1);
    expect(fall?.rounds.flatMap((r) => r.games).some((g) => g.dayNotRecorded === true)).toBe(false);
    // (3) The league keeps points and fouls; the source holds 3-pointers, 2-pointers, free
    // throws and minutes, so each transferred season keeps the standard set (S-239).
    expect(await statisticsOf(league.leagueId, 'Fall 2025')).toBe('standard');
    expect(await statisticsOf(league.leagueId, 'Spring 2026')).toBe('standard');
    const lines = await one<{ count: number }>(
      pglite,
      `select count(*)::int as count from player_game_stats
       where league_id = $1 and (stats ->> 'fg2') is not null and seconds_played is not null`,
      [league.leagueId],
    );
    expect(lines.count).toBeGreaterThan(0);
    // Minutes and 2-pointers, which no set names, are the season's own named list: the one
    // list its box score and statistics page both show (fix 1, L7).
    const named = await one<{ stat_keys: string[] }>(
      pglite,
      `select stat_keys from seasons where league_id = $1 and name = 'Spring 2026'`,
      [league.leagueId],
    );
    // Spring's own games hold 2-pointers and no minutes, so it names no minutes, even as the
    // source's current season (step 2.275, S-244).
    expect(named.stat_keys).toEqual(['points', 'fg3', 'fg2', 'fg1', 'fouls']);

    // A re-run after the admin narrowed a season's statistics leaves them, and makes no
    // round twice.
    const fallRules = await one<{ rules: Record<string, unknown> }>(
      pglite,
      `select rules from seasons where league_id = $1 and name = 'Fall 2025'`,
      [league.leagueId],
    );
    await pglite.query(
      `update seasons set rules = $2 where league_id = $1 and name = 'Fall 2025'`,
      [league.leagueId, JSON.stringify({ ...fallRules.rules, statistics: 'points-fouls' })],
    );
    // The transfer goes only into an unpublished league (a practice league is put back).
    await pglite.query(`update leagues set status = 'draft' where id = $1`, [league.leagueId]);
    const again = await transfer(league);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.refused).toEqual([]);
    expect(await statisticsOf(league.leagueId, 'Fall 2025')).toBe('points-fouls');
    const rounds = await one<{ count: number }>(
      pglite,
      'select count(*)::int as count from rounds where league_id = $1',
      [league.leagueId],
    );
    expect(rounds.count).toBe(3);
  });

  it('never brings back a round the admin renamed or removed, nor moves a game they placed (fix 1)', async () => {
    const league = await draftLeague();
    const first = await transfer(league);
    if (!first.ok) throw new Error(first.problem);
    const roundOf = (season: string, label: string) =>
      one<{ id: string; season_id: string }>(
        pglite,
        `select r.id, r.season_id from rounds r join seasons s on s.id = r.season_id
         where r.league_id = $1 and s.name = $2 and r.label = $3`,
        [league.leagueId, season, label],
      );
    const week1 = await roundOf('Fall 2025', 'Week 1');
    const week2 = await roundOf('Fall 2025', 'Week 2');
    // The admin renames Week 1, puts Week 2's game in it and removes Week 2, as a published
    // schedule does (its activity names the round removed).
    await pglite.query(
      `update rounds set label = 'Opening night' where league_id = $1 and id = $2`,
      [league.leagueId, week1.id],
    );
    await pglite.query('update games set round_id = $2 where league_id = $1 and round_id = $3', [
      league.leagueId,
      week1.id,
      week2.id,
    ]);
    await pglite.query('delete from rounds where league_id = $1 and id = $2', [
      league.leagueId,
      week2.id,
    ]);
    await pglite.query(
      `insert into activity_log (league_id, action, target_type, target_id, summary, details)
       values ($1, 'scheduling.publish_schedule', 'season', $2, 'Published', $3)`,
      [league.leagueId, week2.season_id, JSON.stringify({ roundsRemoved: week2.id })],
    );
    // A season transferred before rounds were made: its games under no round, no round.
    const spring = await roundOf('Spring 2026', 'Week 1');
    await pglite.query('update games set round_id = null where league_id = $1 and round_id = $2', [
      league.leagueId,
      spring.id,
    ]);
    await pglite.query('delete from rounds where league_id = $1 and id = $2', [
      league.leagueId,
      spring.id,
    ]);

    const again = await transfer(league);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.refused).toEqual([]);
    const rounds = (
      await pglite.query<{ season: string; label: string; games: number }>(
        `select s.name as season, r.label,
           (select count(*)::int from games g where g.league_id = r.league_id
              and g.round_id = r.id) as games
         from rounds r join seasons s on s.id = r.season_id
         where r.league_id = $1 order by s.name, r.number`,
        [league.leagueId],
      )
    ).rows.map((r) => [r.season, r.label, r.games]);
    // The rename stands, the removed round stays removed and the placed game stays placed.
    // The earlier season's round is made again, but its games were played: a played game's
    // slot is not the draft's to move (publishing refuses it), so they stay under no round.
    expect(rounds).toEqual([
      ['Fall 2025', 'Opening night', 2],
      ['Spring 2026', 'Week 1', 0],
    ]);
  });
});
