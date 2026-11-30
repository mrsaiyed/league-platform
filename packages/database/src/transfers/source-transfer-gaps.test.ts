// Step 2.259 against the made-up database (T-201): the made-up sample extended with the
// shapes a real export showed (each invented). A dry run lists none of them as not placed,
// the run places them, and the totals check finds no difference for them.
import type { PGlite } from '@electric-sql/pglite';
import {
  describeSourceTotalsCheck,
  describeSourceTransfer,
  eventHandlers,
  keepForfeitOldScore,
  recordForfeit,
  reopenGame,
  type CommandDeps,
  type Job,
  type StandingsTx,
  type TrackerTx,
  type SourceTransferPlan,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gapIds, ids, sampleExportWithGaps } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { sourceGameId, sourceTransferId } from '@srleagues/core';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { commandTransaction } from '../db/command-transaction.ts';
import { accessStore } from '../stores/access-store.ts';
import { activityLogStore } from '../stores/activity-log-store.ts';
import { gamesStore } from '../stores/games-store.ts';
import { liveGamesStore } from '../stores/live-games-store.ts';
import { scoringSessionsStore } from '../stores/scoring-sessions-store.ts';
import { standingsStore } from '../stores/standings-store.ts';
import { hasWalkUpOfUnknownAge } from '../queries/has-walk-up-of-unknown-age.ts';
import { transferSourceExport } from './source-transfer.ts';
import { checkSourceTotals } from './source-totals.ts';

let pglite: PGlite;
let slug: string;
let email: string;
let leagueId: string;
let ownerId: string;
const clock = { now: () => Date.UTC(2026, 10, 29, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
  const league = await newLeague(pglite);
  leagueId = league.leagueId;
  ownerId = league.ownerId;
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
    // A final forfeit with no day takes the same worked-out day (M3).
    expect(planned(outcome.plan, gapIds.g7)).toMatchObject({
      date: noDay?.date,
      dayNotRecorded: true,
      result: { kind: 'forfeit', forfeitingTeamSourceId: ids.teamB },
    });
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

  it('a transferred walk-up is not a child by that alone, and is listed to check in a league that can hold children (S-219)', async () => {
    const gus = await sourceTransferId(leagueId, 'person', gapIds.gus);
    expect(
      await one(pglite, 'select added_by_transfer from roster_entries where person_id = $1', [gus]),
    ).toEqual({ added_by_transfer: true });
    const db = createDatabase({ kind: 'pglite', pglite });
    expect(await withTransaction(db, { leagueId }, (scope) => hasWalkUpOfUnknownAge(scope))).toBe(
      false,
    );
    // An adults' league: nothing to check. A mixed league: Gus is listed.
    const adults = await run(true);
    if (!adults.ok) throw new Error(adults.problem);
    expect(adults.done.ageNotKnown).toEqual([]);
    await pglite.query(`update leagues set audience = 'mixed' where id = $1`, [leagueId]);
    const mixed = await run(true);
    await pglite.query(`update leagues set audience = 'adult' where id = $1`, [leagueId]);
    if (!mixed.ok) throw new Error(mixed.problem);
    expect(mixed.done.ageNotKnown).toEqual([expect.stringMatching(/^Gus Vale \(.+\)$/)]);
    expect(describeSourceTransfer(mixed.plan, mixed.done, true).join('\n')).toContain('Gus Vale');
  });

  it('a run stopped between a forfeit and its old score keeps the score on the re-run (M1); a moved game is not marked again (M4)', async () => {
    const g6 = await sourceGameId(leagueId, ids.s1, gapIds.g6);
    const g5 = await sourceGameId(leagueId, ids.s1, gapIds.g5);
    // The state a stop between the two leaves: the forfeit recorded, no old score kept, and
    // the season not yet opened (S-226: a season is opened once its results are in).
    await pglite.query(
      `update seasons set status = 'draft', is_current = false where league_id = $1 and id = $2`,
      [leagueId, await sourceTransferId(leagueId, 'season', ids.s1)],
    );
    await pglite.query(
      'update games set forfeit_old_home_score = null, forfeit_old_away_score = null where id = $1',
      [g6],
    );
    // The admin moved the day-not-recorded game a day on (which clears its mark).
    await pglite.query(
      `update games set starts_at = starts_at + interval '1 day', day_not_recorded = false where id = $1`,
      [g5],
    );
    const again = await run(false);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.refused).toEqual([]);
    expect(
      await one(
        pglite,
        'select forfeit_old_home_score, forfeit_old_away_score from games where id = $1',
        [g6],
      ),
    ).toEqual({ forfeit_old_home_score: 50, forfeit_old_away_score: 48 });
    expect(await one(pglite, 'select day_not_recorded from games where id = $1', [g5])).toEqual({
      day_not_recorded: false,
    });
    // The forfeit with no day, not moved, keeps its mark.
    const g7 = await sourceGameId(leagueId, ids.s1, gapIds.g7);
    expect(await one(pglite, 'select day_not_recorded from games where id = $1', [g7])).toEqual({
      day_not_recorded: true,
    });
  });

  it('a forfeit explains only its own lines: any further difference of the same player is named (H1)', async () => {
    const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const pts = D(51);
    const data = sampleExportWithGaps();
    const line = (gameId: string, playerId: string, value: number) => ({
      gameId,
      playerId,
      statDefinitionId: pts,
      teamId: ids.teamA,
      value,
    });
    const changed = {
      ...data,
      // Kit: lines in the forfeit only. Lou: in the forfeit and in an ordinary game.
      people: [...data.people, { id: D(90) }, { id: D(91) }],
      players: [
        ...data.players,
        { id: D(92), seasonId: ids.s1, personId: D(90), name: 'Kit Moss', jerseyNumber: null },
        { id: D(93), seasonId: ids.s1, personId: D(91), name: 'Lou Penn', jerseyNumber: null },
      ],
      gameStats: [
        ...data.gameStats,
        // Ada: 10 points more in an ordinary game, beside her forfeit lines.
        line(ids.g1, D(61), 10),
        line(gapIds.g6, D(92), 3),
        line(gapIds.g6, D(93), 3),
        line(ids.g1, D(93), 5),
      ],
    };
    const check = await checkSourceTotals({ pglite, league: slug, data: changed });
    if (!check.ok) throw new Error(check.problem);
    const of = (name: string, what: string) =>
      check.check.differences.find((d) => d.name === name && d.what === what);
    const byForfeit = (name: string, what: string) =>
      of(name, what)?.explainedBy.some((e) => e.kind === 'forfeit-lines-not-counted');
    expect(of('Ada Lane', 'points')?.explainedBy).toEqual([]);
    expect(byForfeit('Ada Lane', 'games-played')).toBe(true);
    expect(byForfeit('Kit Moss', 'row')).toBe(true);
    expect(of('Lou Penn', 'row')?.explainedBy).toEqual([]);
    expect(check.check.agrees).toBe(false);
  });

  it("a re-run never puts the old score back on an admin's own ruling (M-A of the confirming look)", async () => {
    const g6 = await sourceGameId(leagueId, ids.s1, gapIds.g6);
    const db = createDatabase({ kind: 'pglite', pglite });
    const deps: CommandDeps<TrackerTx & StandingsTx> = {
      transaction: commandTransaction(db, (scope) => ({
        jobs: { enqueue: async (_job: Job) => {} },
        games: gamesStore(scope),
        scoringSessions: scoringSessionsStore(scope),
        liveGames: liveGamesStore(scope),
        clock,
        standings: standingsStore(scope),
        access: accessStore(scope),
        activity: activityLogStore(scope),
      })),
      events: eventHandlers,
      log: () => {},
      now: () => 0,
    };
    const as = { leagueId, accountId: ownerId, requestId: 'r-1' };
    const before = await one<{ version: number; forfeiting: string; old_home: number | null }>(
      pglite,
      `select version, case when home_score < away_score then home_team_id else away_team_id end
         as forfeiting, forfeit_old_home_score as old_home from games where id = $1`,
      [g6],
    );
    expect(before).toMatchObject({ old_home: 50 });
    // The admin reopens the transfer's forfeit and rules it again, the same team forfeiting:
    // the real commands, so a correction is written and the old score is cleared.
    const reopened = await reopenGame(
      as,
      { gameId: g6, version: before.version, reason: 'Ruled again by the admin' },
      deps,
    );
    if (!reopened.ok) throw new Error(reopened.error.code);
    const ruled = await recordForfeit(
      as,
      { gameId: g6, version: reopened.value.version, forfeitingTeamId: before.forfeiting },
      deps,
    );
    if (!ruled.ok) throw new Error(ruled.error.code);
    const ruling = await one(
      pglite,
      `select status, home_score, away_score, forfeit_old_home_score, forfeit_old_away_score
       from games where id = $1`,
      [g6],
    );
    expect(ruling).toMatchObject({ status: 'forfeit', forfeit_old_home_score: null });
    const again = await run(false);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.refused).toEqual([]);
    expect(
      await one(
        pglite,
        `select status, home_score, away_score, forfeit_old_home_score, forfeit_old_away_score
         from games where id = $1`,
        [g6],
      ),
    ).toEqual(ruling);
    // Its season came over whole, so the transfer finished it (S-226): read-only (O-12).
    expect(await keepForfeitOldScore(as, { gameId: g6, home: 50, away: 48 }, deps)).toEqual({
      ok: false,
      error: { code: 'season-archived' },
    });
    // In a season still running, the store itself refuses an old score on a corrected
    // forfeit, whoever calls it.
    await pglite.query(`update seasons set status = 'active' where league_id = $1 and id = $2`, [
      leagueId,
      await sourceTransferId(leagueId, 'season', ids.s1),
    ]);
    const kept = await keepForfeitOldScore(as, { gameId: g6, home: 50, away: 48 }, deps);
    expect(kept).toEqual({ ok: false, error: { code: 'game-not-found' } });
  });
});
