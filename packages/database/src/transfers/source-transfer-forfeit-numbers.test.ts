// Step 2.287, against the made-up database (T-201): the owner chooses how a ruled forfeit's
// numbers count (S-300). The sample's game the old site scored 50 to 48 and then ruled a
// forfeit against the home team: by default it comes across as played, the players' season
// totals include it, the standings show the forfeit (the home team loses) and the totals
// check finds no difference; a re-run with the other answer is refused and changes nothing.
import type { PGlite } from '@electric-sql/pglite';
import {
  type CommandContext,
  describeSourceTotalsCheck,
  describeSourceTransfer,
  reopenGame,
  reopenOwnResult,
  restoreAdjustment,
  ruledForfeitReason,
  sourceGameId,
  sourceTransferId,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { gapIds, ids, sampleExportWithGaps } from './source-transfer-sample.test-helper.ts';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import { accessStore } from '../stores/access-store.ts';
import { activityLogStore } from '../stores/activity-log-store.ts';
import { gamesStore } from '../stores/games-store.ts';
import { liveGamesStore } from '../stores/live-games-store.ts';
import { scoringSessionsStore } from '../stores/scoring-sessions-store.ts';
import { standingsStore } from '../stores/standings-store.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { gameInList, gamesForLists } from '../queries/games-for-lists.ts';
import { checkSourceTotals } from './source-totals.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
const clock = { now: () => Date.UTC(2026, 11, 2, 12, 0, 0) };
beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

type Made = { leagueId: string; slug: string; email: string };
async function madeUpLeague(): Promise<Made> {
  const league = await newLeague(pglite);
  await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  const { slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    league.leagueId,
  ]);
  const { email } = await one<{ email: string }>(
    pglite,
    'select email from accounts where id = $1',
    [league.ownerId],
  );
  return { leagueId: league.leagueId, slug, email };
}

const run = (at: Made, forfeitNumbers?: 'as-old-site' | 'not-counted') =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data: sampleExportWithGaps(),
    dryRun: false,
    clock,
    ...(forfeitNumbers === undefined ? {} : { forfeitNumbers }),
  });

/** Everything a run could change, to prove a refused run changed nothing. */
const everything = async (leagueId: string) =>
  (
    await pglite.query(
      `select (select json_agg(g order by g.id) from (select id, status, home_score, away_score,
                ruled_forfeit_team_id, forfeit_old_home_score, version from games
                where league_id = $1) g) as games,
              (select count(*) from standings_adjustments where league_id = $1) as adjustments,
              (select count(*) from player_game_stats where league_id = $1) as lines`,
      [leagueId],
    )
  ).rows[0];

describe("a ruled forfeit's numbers (step 2.287)", () => {
  it('by default: played, its numbers counted, the standings show the forfeit, no difference', async () => {
    const at = await madeUpLeague();
    const outcome = await run(at);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.refused).toEqual([]);
    const g6 = await sourceGameId(at.leagueId, ids.s1, gapIds.g6);
    const teamA = await sourceTransferId(at.leagueId, 'team', ids.teamA);
    expect(
      await one(
        pglite,
        `select status, home_score, away_score, ruled_forfeit_team_id as ruled from games
         where league_id = $1 and id = $2`,
        [at.leagueId, g6],
      ),
    ).toEqual({ status: 'final', home_score: 50, away_score: 48, ruled: teamA });
    // The standings: the home team won 50 to 48 on the court but was ruled against.
    const adjustments = await pglite.query<{
      team: string;
      wins: number;
      losses: number;
      reason: string;
    }>(
      `select team_id as team, wins, losses, reason from standings_adjustments
       where league_id = $1 order by wins`,
      [at.leagueId],
    );
    expect(
      adjustments.rows.every((a) => a.reason.startsWith('Ruled a forfeit by the league (')),
    ).toBe(true);
    expect(adjustments.rows.map((a) => [a.team === teamA, a.wins, a.losses])).toEqual([
      [true, -1, 1],
      [false, 1, -1],
    ]);
    const report = describeSourceTransfer(outcome.plan, outcome.done, false);
    expect(report.some((l) => l.startsWith("Count the old site's numbers"))).toBe(true);
    // The players' season totals include the game, and the totals check finds no difference.
    const check = await checkSourceTotals({
      pglite,
      league: at.slug,
      data: sampleExportWithGaps(),
    });
    if (!check.ok) throw new Error(check.problem);
    const words = describeSourceTotalsCheck(check.check);
    // No difference nothing explains, none at all in the teams' records and points; the one
    // explained difference is the sample's own gap (a player not added), not this game.
    expect(check.check.agrees).toBe(true);
    expect(check.check.ruledCountedAsPlayed).toBe(1);
    expect(check.check.differences.filter((d) => d.scope === 'team')).toEqual([]);
    // Checked per stage (step 2.302 part b): the sample has no playoff week, so Zed's row is
    // missing from "All" and "Regular season" alike, and the ruled game adds no difference.
    expect(check.check.differences.map((d) => [d.name, d.stage, d.what])).toEqual([
      ['Zed', 'all', 'row'],
      ['Zed', 'regular', 'row'],
    ]);
    expect(words).toContain(
      "One game the old site ruled a forfeit counts as played, as you chose: its points count in both teams' points, the ruling sets the win and the loss.",
    );
    expect(words.some((l) => l.startsWith('Every difference is explained'))).toBe(true);
    // A re-run with the same answer changes nothing.
    const before = await everything(at.leagueId);
    const again = await run(at, 'as-old-site');
    if (!again.ok) throw new Error(again.problem);
    expect(await everything(at.leagueId)).toEqual(before);
    // A re-run with the other answer is refused, naming the game, and changes nothing.
    const other = await run(at, 'not-counted');
    expect(other.ok).toBe(false);
    if (other.ok) return;
    expect(other.problem).toBe('forfeit-numbers-differ');
    expect(other.games).toHaveLength(1);
    expect(await everything(at.leagueId)).toEqual(before);
  });

  it("a playoff week's ruled forfeit keeps its ruling but no standings adjustment (lane 2.303 merge)", async () => {
    const at = await madeUpLeague();
    const sample = sampleExportWithGaps();
    const week = sample.games.find((g) => g.id === gapIds.g6)?.week;
    if (week === undefined) throw new Error('the sample has no g6');
    const data = {
      ...sample,
      seasons: sample.seasons.map((s) => (s.id === ids.s1 ? { ...s, playoffWeeks: [week] } : s)),
    };
    const outcome = await transferSourceExport({
      pglite,
      league: at.slug,
      actorEmail: at.email,
      data,
      dryRun: false,
      clock,
    });
    if (!outcome.ok) throw new Error(outcome.problem);
    const g6 = await sourceGameId(at.leagueId, ids.s1, gapIds.g6);
    const game = await one<{ ruled: string | null }>(
      pglite,
      'select ruled_forfeit_team_id as ruled from games where league_id = $1 and id = $2',
      [at.leagueId, g6],
    );
    expect(game.ruled).not.toBeNull();
    const adjustments = await pglite.query(
      'select id from standings_adjustments where league_id = $1',
      [at.leagueId],
    );
    expect(adjustments.rows).toEqual([]);
    // The standings (regular season) and the check agree: the game is a playoff game.
    const check = await checkSourceTotals({ pglite, league: at.slug, data });
    if (!check.ok) throw new Error(check.problem);
    expect(check.check.differences.filter((d) => d.scope === 'team')).toEqual([]);
    expect(check.check.ruledCountedAsPlayed).toBe(0);
    expect(check.check.agrees).toBe(true);
  });

  it("the other answer gives today's forfeit, and switching to the default is refused", async () => {
    const at = await madeUpLeague();
    const outcome = await run(at, 'not-counted');
    if (!outcome.ok) throw new Error(outcome.problem);
    const g6 = await sourceGameId(at.leagueId, ids.s1, gapIds.g6);
    expect(
      await one(
        pglite,
        `select status, forfeit_old_home_score as old, ruled_forfeit_team_id as ruled
         from games where league_id = $1 and id = $2`,
        [at.leagueId, g6],
      ),
    ).toEqual({ status: 'forfeit', old: 50, ruled: null });
    // Today's totals check: no points counted, each difference named by the forfeit game.
    const check = await checkSourceTotals({
      pglite,
      league: at.slug,
      data: sampleExportWithGaps(),
    });
    if (!check.ok) throw new Error(check.problem);
    expect(check.check.ruledCountedAsPlayed).toBe(0);
    expect(check.check.agrees).toBe(true);
    expect(check.check.differences.filter((d) => d.scope === 'team')).toEqual([]);
    const before = await everything(at.leagueId);
    const other = await run(at);
    expect(other.ok ? 'ran' : other.problem).toBe('forfeit-numbers-differ');
    expect(await everything(at.leagueId)).toEqual(before);
  });

  it('finds its two adjustments by the game, never adds one back, and a reopening takes them off (fix round 1, M1 and H1)', async () => {
    const at = await madeUpLeague();
    const first = await run(at);
    if (!first.ok) throw new Error(first.problem);
    const g6 = await sourceGameId(at.leagueId, ids.s1, gapIds.g6);
    const adjustments = async () =>
      (
        await pglite.query<{ id: string; game: string | null; binned: boolean }>(
          `select id, ruled_forfeit_game_id as game, deleted_at is not null as binned
           from standings_adjustments where league_id = $1 order by id`,
          [at.leagueId],
        )
      ).rows;
    const made = await adjustments();
    expect(made.map((a) => [a.game, a.binned])).toEqual([
      [g6, false],
      [g6, false],
    ]);
    // Their reason text changed by hand: a re-run still finds them by the game.
    await pglite.query(
      `update standings_adjustments set reason = 'Changed by the owner' where league_id = $1`,
      [at.leagueId],
    );
    const renamed = await run(at);
    if (!renamed.ok) throw new Error(renamed.problem);
    expect(await adjustments()).toEqual(made);
    // One the owner binned stays binned; emptied from the bin, none comes back.
    await pglite.query(`update standings_adjustments set deleted_at = now() where league_id = $1`, [
      at.leagueId,
    ]);
    const binned = await run(at);
    if (!binned.ok) throw new Error(binned.problem);
    expect((await adjustments()).map((a) => a.binned)).toEqual([true, true]);
    await pglite.query(`delete from standings_adjustments where league_id = $1`, [at.leagueId]);
    const emptied = await run(at);
    if (!emptied.ok) throw new Error(emptied.problem);
    expect(emptied.done.refused).toEqual([]);
    expect(await adjustments()).toEqual([]);

    // Another league: the admin reopens the ruled game; its two adjustments go to the bin
    // in the same transaction, each logged, and the ruling is cleared.
    const other = await madeUpLeague();
    const ran = await run(other);
    if (!ran.ok) throw new Error(ran.problem);
    const game = await sourceGameId(other.leagueId, ids.s1, gapIds.g6);
    const { version, owner } = await one<{ version: number; owner: string }>(
      pglite,
      `select g.version, (select a.id from accounts a where a.email = $3) as owner
       from games g where g.league_id = $1 and g.id = $2`,
      [other.leagueId, game, other.email],
    );
    const db = createDatabase({ kind: 'pglite', pglite });
    const as: CommandContext = { leagueId: other.leagueId, accountId: owner, requestId: 'reopen' };
    const reopened = await reopenGame(
      as,
      { gameId: game, version, reason: 'Recording it another way' },
      {
        transaction: commandTransaction(db, (scope) => ({
          jobs: { enqueue: async () => {} },
          games: gamesStore(scope),
          scoringSessions: scoringSessionsStore(scope),
          liveGames: liveGamesStore(scope),
          clock,
          access: accessStore(scope),
          activity: activityLogStore(scope),
        })),
        events: [],
        log: () => {},
        now: () => clock.now(),
      },
    );
    expect(reopened).toMatchObject({ ok: true });
    const after = await pglite.query<{ binned: boolean }>(
      `select deleted_at is not null as binned from standings_adjustments
       where league_id = $1 and ruled_forfeit_game_id = $2`,
      [other.leagueId, game],
    );
    expect(after.rows).toEqual([{ binned: true }, { binned: true }]);
    const logged = await pglite.query<{ action: string; game: string | null }>(
      `select action, details ->> 'game' as game from activity_log
       where league_id = $1 and action in ('standings.remove_adjustment', 'games.reopen_game')
       order by action`,
      [other.leagueId],
    );
    expect(logged.rows).toEqual([
      { action: 'games.reopen_game', game: null },
      { action: 'standings.remove_adjustment', game },
      { action: 'standings.remove_adjustment', game },
    ]);
    expect(
      await one(pglite, 'select ruled_forfeit_team_id as ruled from games where id = $1', [game]),
    ).toEqual({ ruled: null });
  });

  it('the scorekeeper’s door bins them too, and the bin will not bring them back without the ruling (fix round 3, C1, C2 and C4)', async () => {
    const at = await madeUpLeague();
    const ran = await run(at);
    if (!ran.ok) throw new Error(ran.problem);
    const game = await sourceGameId(at.leagueId, ids.s1, gapIds.g6);
    const { version, owner } = await one<{ version: number; owner: string }>(
      pglite,
      `select g.version, (select a.id from accounts a where a.email = $3) as owner
       from games g where g.league_id = $1 and g.id = $2`,
      [at.leagueId, game, at.email],
    );
    const db = createDatabase({ kind: 'pglite', pglite });
    const as: CommandContext = { leagueId: at.leagueId, accountId: owner, requestId: 'own' };
    const deps = {
      transaction: commandTransaction(db, (scope) => ({
        jobs: { enqueue: async () => {} },
        games: gamesStore(scope),
        standings: standingsStore(scope),
        scoringSessions: scoringSessionsStore(scope),
        liveGames: liveGamesStore(scope),
        clock,
        access: accessStore(scope),
        activity: activityLogStore(scope),
      })),
      events: [],
      log: () => {},
      now: () => clock.now(),
    };
    const pair = async () =>
      (
        await pglite.query<{ id: string; binned: boolean }>(
          `select id, deleted_at is not null as binned from standings_adjustments
           where league_id = $1 and ruled_forfeit_game_id = $2 order by id`,
          [at.leagueId, game],
        )
      ).rows;
    const [first] = await pair();
    if (first === undefined) throw new Error('no pair');
    // What the reopen line and the box score read: the ruling, and its pair counted (C4).
    const shown = () =>
      withTransaction(db, { leagueId: at.leagueId }, async (scope) => {
        const found = await gamesStore(scope).find(game);
        const [listed] = await gamesForLists(scope, owner, {
          time_zone: 'UTC',
          today: '2026-12-02',
        })
          .where('g.id', '=', game)
          .execute();
        return {
          ruled: found?.ruledForfeit === true,
          adjusted: found?.ruledForfeitAdjusted === true,
          listed: listed !== undefined && gameInList(listed).game.ruledForfeit === true,
        };
      });
    expect(await shown()).toEqual({ ruled: true, adjusted: true, listed: true });
    // Taken off by hand: the ruling stays, but a reopening has nothing to take off.
    await pglite.query(`update standings_adjustments set deleted_at = now() where league_id = $1`, [
      at.leagueId,
    ]);
    expect(await shown()).toEqual({ ruled: true, adjusted: false, listed: false });
    // Brought back while the game keeps its ruling: allowed.
    expect(await restoreAdjustment(as, { adjustmentId: first.id }, deps)).toMatchObject({
      ok: true,
    });
    expect((await pair()).map((a) => a.binned)).toEqual([false, false]);
    expect(await shown()).toEqual({ ruled: true, adjusted: true, listed: true });

    const reopened = await reopenOwnResult(
      as,
      { gameId: game, version, reason: 'Recording it another way' },
      deps,
    );
    expect(reopened).toMatchObject({ ok: true });
    expect((await pair()).map((a) => a.binned)).toEqual([true, true]);
    expect(
      await one(pglite, 'select ruled_forfeit_team_id as ruled from games where id = $1', [game]),
    ).toEqual({ ruled: null });
    // The ruling is gone with the reopening: the bin refuses the pair.
    expect(await restoreAdjustment(as, { adjustmentId: first.id }, deps)).toEqual({
      ok: false,
      error: { code: 'adjustment-game-changed' },
    });
    expect((await pair()).map((a) => a.binned)).toEqual([true, true]);
  });
});
