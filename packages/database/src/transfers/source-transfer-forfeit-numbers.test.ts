// Step 2.287, against the made-up database (T-201): the owner chooses how a ruled forfeit's
// numbers count (S-300). The sample's game the old site scored 50 to 48 and then ruled a
// forfeit against the home team: by default it comes across as played, the players' season
// totals include it, the standings show the forfeit (the home team loses) and the totals
// check finds no difference; a re-run with the other answer is refused and changes nothing.
import type { PGlite } from '@electric-sql/pglite';
import {
  describeSourceTotalsCheck,
  describeSourceTransfer,
  ruledForfeitReason,
  sourceGameId,
  sourceTransferId,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { gapIds, ids, sampleExportWithGaps } from './source-transfer-sample.test-helper.ts';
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
    expect(check.check.differences.map((d) => [d.name, d.what])).toEqual([['Zed', 'row']]);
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
});
