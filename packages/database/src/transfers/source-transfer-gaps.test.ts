// Step 2.259 against the made-up database (T-201): the made-up sample extended with the
// shapes a real export showed (each invented). A dry run lists none of them as not placed,
// the run places them, and the totals check finds no difference for them.
import type { PGlite } from '@electric-sql/pglite';
import {
  describeSourceTotalsCheck,
  describeSourceTransfer,
  type SourceTransferPlan,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gapIds, ids, sampleExportWithGaps } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { sourceGameId, sourceTransferId } from '@srleagues/core';
import { transferSourceExport } from './source-transfer.ts';
import { checkSourceTotals } from './source-totals.ts';

let pglite: PGlite;
let slug: string;
let email: string;
let leagueId: string;
const clock = { now: () => Date.UTC(2026, 10, 29, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
  const league = await newLeague(pglite);
  leagueId = league.leagueId;
  await newSeason(pglite, leagueId, league.defaultProgramId, { slug: 'first', isCurrent: true });
  ({ slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    leagueId,
  ]));
  ({ email } = await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [
    league.ownerId,
  ]));
});
afterAll(async () => {
  await pglite.close();
});

const run = (dryRun: boolean) =>
  transferSourceExport({
    pglite,
    league: slug,
    actorEmail: email,
    data: sampleExportWithGaps(),
    dryRun,
    clock,
  });
const planned = (plan: SourceTransferPlan, gameSourceId: string) =>
  plan.games.find((g) => g.sourceId === gameSourceId);

describe('the real export’s shapes (step 2.259)', () => {
  it('a dry run lists none of them as not placed, and says which day was worked out', async () => {
    const outcome = await run(true);
    if (!outcome.ok) throw new Error(outcome.problem);
    const kinds = outcome.plan.notPlaced.map((n) => n.kind);
    expect(kinds).not.toContain('game-without-day');
    expect(kinds).not.toContain('forfeit-lines-left-out');
    // (2) Played, then ruled a forfeit: the forfeit comes over with its old score (S-218).
    expect(planned(outcome.plan, gapIds.g6)?.result).toEqual({
      kind: 'forfeit',
      forfeitingTeamSourceId: ids.teamA,
      oldScore: { home: 50, away: 48, lines: 2 },
    });
    // Dee is registered on no team and played no game: still listed. Gus played: not.
    expect(
      outcome.plan.notPlaced
        .filter((n) => n.kind === 'registration-on-no-team')
        .map((n) => ('name' in n ? n.name : '')),
    ).toEqual(['Dee Fox']);
    expect(
      outcome.plan.rosters.find((r) => r.personSourceId === gapIds.gus)?.addedAtGameSourceId,
    ).toBe(gapIds.g5);
    // (1) The week before's day plus seven days, marked "day not recorded".
    const week2 = planned(outcome.plan, ids.g2);
    const noDay = planned(outcome.plan, gapIds.g5);
    expect(noDay?.dayNotRecorded).toBe(true);
    expect(week2?.dayNotRecorded).toBeUndefined();
    const plusSeven = new Date(Date.parse(`${week2?.date ?? ''}T12:00:00Z`) + 7 * 86_400_000);
    expect(noDay?.date).toBe(plusSeven.toISOString().slice(0, 10));
    expect(noDay?.time).toBe(week2?.time);
    const words = describeSourceTransfer(outcome.plan, outcome.done, true).join('\n');
    expect(words).toContain('day not recorded');
    expect(words).toContain('the old score 50 to 48, 2 statistic values not counted');
    expect(
      await one(pglite, 'select count(*)::int as n from games where league_id = $1', [leagueId]),
    ).toEqual({ n: 0 });
  });

  it('--apply places them, and the totals check finds no difference for them', async () => {
    const outcome = await run(false);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.refused).toEqual([]);
    const g5 = await sourceGameId(leagueId, ids.s1, gapIds.g5);
    expect(
      await one(
        pglite,
        'select status, home_score, away_score, day_not_recorded from games where id = $1',
        [g5],
      ),
    ).toEqual({ status: 'final', home_score: 14, away_score: 12, day_not_recorded: true });
    const g2 = await sourceGameId(leagueId, ids.s1, ids.g2);
    expect(await one(pglite, 'select day_not_recorded from games where id = $1', [g2])).toEqual({
      day_not_recorded: false,
    });
    const check = await checkSourceTotals({ pglite, league: slug, data: sampleExportWithGaps() });
    if (!check.ok) throw new Error(check.problem);
    // (2) The forfeit's lines are not counted: each difference names that game.
    const g6 = await sourceGameId(leagueId, ids.s1, gapIds.g6);
    expect(
      await one(
        pglite,
        'select status, forfeit_old_home_score, forfeit_old_away_score from games where id = $1',
        [g6],
      ),
    ).toEqual({ status: 'forfeit', forfeit_old_home_score: 50, forfeit_old_away_score: 48 });
    expect(
      await one(pglite, 'select count(*)::int as n from player_game_stats where game_id = $1', [
        g6,
      ]),
    ).toEqual({ n: 0 });
    const byForfeit = check.check.differences.filter((d) => d.name !== 'Zed');
    expect(byForfeit.map((d) => [d.name, d.what]).sort()).toEqual(
      [
        ['Ada Lane', 'games-played'],
        ['Ada Lane', 'points'],
        ['Bo Reed', 'games-played'],
        ['Bo Reed', 'points'],
      ].sort(),
    );
    for (const d of byForfeit) {
      expect(d.explainedBy).toEqual([
        {
          kind: 'forfeit-lines-not-counted',
          season: expect.any(String),
          game: expect.stringMatching(/^week 1, .+ v .+$/),
        },
      ]);
    }
    expect(check.check.differences.filter((d) => d.name === 'Zed').map((d) => d.what)).toEqual([
      'row',
    ]);
    const page = describeSourceTotalsCheck(check.check).join('\n');
    expect(page).toContain('was ruled a forfeit');
    expect(page).not.toMatch(/forfeit[^\n]*not placed/);
    // (3) The person registered on no team is on it as a walk-up of the game, and counts.
    const team = await sourceTransferId(leagueId, 'team', ids.teamA);
    const gus = await sourceTransferId(leagueId, 'person', gapIds.gus);
    expect(
      await one(
        pglite,
        'select added_at_game_id, needs_review, jersey_number from roster_entries where team_id = $1 and person_id = $2',
        [team, gus],
      ),
    ).toEqual({ added_at_game_id: g5, needs_review: false, jersey_number: '22' });
    const s1 = await sourceTransferId(leagueId, 'season', ids.s1);
    const totals = await one<{
      games_played: number;
      stats: { stats: { points: { total: number } } };
    }>(
      pglite,
      'select games_played, stats from season_player_totals where season_id = $1 and person_id = $2',
      [s1, gus],
    );
    expect([totals.games_played, totals.stats.stats.points.total]).toEqual([1, 4]);
    expect(check.check.agrees).toBe(true);
    // A second run finds everything and changes nothing.
    const again = await run(false);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made).toEqual({
      seasons: 0,
      divisions: 0,
      teams: 0,
      people: 0,
      rosterPlaces: 0,
      games: 0,
      results: 0,
    });
    expect(again.done.refused).toEqual([]);
  });
});
