// Step 2.341 (T-1066, S-392): a corrected or added play carries its own period, or the one
// the admin gives the save, so team fouls and the play-by-play count it there and the
// box score's totals do not move.
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import { defaultNamePolicy, signedInViewer } from '../../people/index.ts';
import { playTimeKey } from '../corrected-play-times.ts';
import { readState } from '../live-game.ts';
import { awayTeamId, homeTeamId, leagueId, ownerId } from '../memory-games.test-helper.ts';
import type { GamesReadStore } from '../read-ports.ts';
import { readGamePage } from '../queries/read-game-page.ts';
import {
  awayIds,
  gameId,
  homeIds,
  setUp,
  tap,
  versionOf,
  type Tracker,
} from '../reopen-game.test-helper.ts';
import { correctTrackedBoxScore } from './correct-tracked-box-score.ts';
import { readTrackedBoxScore } from './read-tracked-box-score.ts';
import { reopenGame } from './reopen-game.ts';

const [h0 = '', h1 = ''] = homeIds;
const [a0 = ''] = awayIds;

/** Four quarters: h0's foul in Q1 (it was h1's), h1's foul in Q4, a basket each half; ended, reopened. */
async function fourQuarters(): Promise<Tracker> {
  const t = setUp();
  await tap(t, [
    { type: 'lineup', side: 'home', playerIds: homeIds },
    { type: 'lineup', side: 'away', playerIds: awayIds },
    { type: 'start' },
    { type: 'score', side: 'away', playerId: a0, points: 2 },
    { type: 'foul', side: 'home', playerId: h0 },
    { type: 'period', period: 2 },
    { type: 'period', period: 3 },
    { type: 'score', side: 'home', playerId: h1, points: 3 },
    { type: 'period', period: 4 },
    { type: 'foul', side: 'home', playerId: h1 },
  ]);
  t.clock.advance(1800);
  expect(await tap(t, [{ type: 'end' }])).toEqual(['accepted']);
  const reopen = await reopenGame(
    t.as(ownerId),
    { gameId, version: versionOf(t), reason: 'The first foul was the other player’s' },
    t.deps,
  );
  expect(reopen.ok).toBe(true);
  return t;
}

const stateOf = (t: Tracker) => {
  const saved = t.db.state.states.find((s) => s.gameId === gameId);
  if (saved === undefined) throw new Error('no state');
  return readState(saved.state);
};

/** The home team's standing fouls in `period`, as the engine counts team fouls. */
const homeFoulsIn = (t: Tracker, period: number) => {
  const { standing, players } = basketball.derive(stateOf(t));
  return Object.entries(standing)
    .filter(([id]) => players[id]?.side === 'home')
    .flatMap(([, periods]) => periods)
    .filter((p) => p === period).length;
};

async function correct(t: Tracker, lines: object[], period?: number) {
  const read = await readTrackedBoxScore(t.as(ownerId), { gameId }, t.deps);
  if (!read.ok) throw new Error(`read refused: ${read.error.code}`);
  return correctTrackedBoxScore(
    t.as(ownerId),
    {
      gameId,
      sequence: read.value.sequence,
      lines,
      ...(period === undefined ? {} : { period }),
    },
    t.deps,
  );
}

/** The public play-by-play of the game as its page reads it from the saved state. */
async function playByPlay(t: Tracker) {
  const state = stateOf(t);
  const store: GamesReadStore = {
    findGame: async (id) =>
      id === gameId
        ? {
            id,
            seasonId: 's',
            homeTeamId,
            awayTeamId,
            startsAt: null,
            status: 'live',
            captureMode: 'live',
            homeScore: null,
            awayScore: null,
            overtimePeriods: null,
            finalizedAt: null,
            binned: false,
            rules: null,
          }
        : undefined,
    seasonStatistics: async () => ({ statKeys: [], rules: null }),
    teams: async () =>
      [homeTeamId, awayTeamId].map((id) => ({
        id,
        name: id === homeTeamId ? 'Home' : 'Away',
        slug: id === homeTeamId ? 'h' : 'a',
        color: null,
        statsVisibility: 'everyone' as const,
        rosterVisibility: 'shown' as const,
      })),
    state: async () => state,
    lines: async () => [],
    people: async () => [],
    correctedOn: async () => undefined,
    resultBeingCorrected: async () => undefined,
  };
  const admin = signedInViewer(leagueId, { accountId: ownerId, isOwner: true, grants: [] });
  const page = await readGamePage(
    store,
    { gameId },
    { leagueId, viewer: admin, audience: 'adult', policy: defaultNamePolicy },
  );
  if (!page.ok) throw new Error('the page was not read');
  return page.value.plays;
}

describe('a corrected play keeps its own period (step 2.341, T-1066)', () => {
  it('a Q1 foul moved to another player stays in Q1: Q1’s team fouls hold it, Q4’s do not, the play-by-play shows it in Q1', async () => {
    const t = await fourQuarters();
    expect(stateOf(t).rules.periods).toBe(4);
    expect([homeFoulsIn(t, 1), homeFoulsIn(t, 4)]).toEqual([1, 1]);
    const result = await correct(t, [
      { teamId: homeTeamId, personId: h0, fouls: 0 },
      { teamId: homeTeamId, personId: h1, fouls: 2 },
    ]);
    expect(result.ok).toBe(true);
    expect([homeFoulsIn(t, 1), homeFoulsIn(t, 4)]).toEqual([1, 1]);
    expect(basketball.derive(stateOf(t)).teams.home.periodFouls).toBe(1);
    // The box score's totals are unchanged by the move: two home fouls, both now h1's.
    const lines = basketball.derive(stateOf(t)).players;
    expect([
      lines[h0]?.fouls,
      lines[h1]?.fouls,
      basketball.derive(stateOf(t)).teams.home.fouls,
    ]).toEqual([0, 2, 2]);
    const fouls = (await playByPlay(t)).filter((p) => p.type === 'foul');
    // In the order they count (T-1067): the moved foul stands in Q1, before Q4's.
    expect(fouls.map((p) => p.period)).toEqual([1, 1, 4]);
  });

  it('the period the admin gives: an added foul and basket land there, the score by period follows, the event keeps it', async () => {
    const t = await fourQuarters();
    const before = t.db.state.events.length;
    const thirdStarts = stateOf(t).plays.find((p) => p.type === 'period' && p.period === 3);
    const result = await correct(t, [{ teamId: homeTeamId, personId: h0, fouls: 2 }], 2);
    expect(result.ok).toBe(true);
    expect([homeFoulsIn(t, 2), homeFoulsIn(t, 4)]).toEqual([1, 1]);
    const added = stateOf(t).plays.at(-1);
    expect(added).toMatchObject({
      type: 'foul',
      period: 2,
      clockMs: 0,
      elapsedMs: thirdStarts?.elapsedMs,
    });
    expect(t.db.state.events.slice(before).map((e) => e.payload[playTimeKey])).toEqual([
      { period: 2, clockMs: 0, elapsedMs: thirdStarts?.elapsedMs },
    ]);
    // A basket given to Q1 counts in Q1's score, not Q4's; the total moves by its points.
    const score = await correct(t, [{ teamId: homeTeamId, personId: h0, fg2: 1 }], 1);
    expect(score.ok).toBe(true);
    expect(basketball.scoreByPeriod(stateOf(t).plays).home).toEqual([2, 0, 3]);
    // In Q1, after Q1's own plays, with the running score at that point (T-1067).
    const baskets = (await playByPlay(t)).filter((p) => p.type === 'score');
    expect(baskets.map((p) => [p.period, p.score])).toEqual([
      [1, { home: 0, away: 2 }],
      [1, { home: 2, away: 2 }],
      [3, { home: 5, away: 2 }],
    ]);
  });

  it('the game’s own period keeps the engine’s stamp; a moved foul given another period goes to its end', async () => {
    const t = await fourQuarters();
    const before = t.db.state.events.length;
    expect((await correct(t, [{ teamId: homeTeamId, personId: h0, fouls: 2 }], 4)).ok).toBe(true);
    expect(stateOf(t).plays.at(-1)).toMatchObject({ type: 'foul', period: 4 });
    expect(t.db.state.events.slice(before).map((e) => playTimeKey in e.payload)).toEqual([false]);
    expect(homeFoulsIn(t, 4)).toBe(2);
    // h1's Q4 foul was h0's... in Q3 after all: moved, and given period 3.
    const thirdEnds = stateOf(t).plays.find((p) => p.type === 'period' && p.period === 4);
    const moved = await correct(
      t,
      [
        { teamId: homeTeamId, personId: h1, fouls: 0 },
        { teamId: homeTeamId, personId: h0, fouls: 3 },
      ],
      3,
    );
    expect(moved.ok).toBe(true);
    expect(stateOf(t).plays.at(-1)).toMatchObject({
      type: 'foul',
      playerId: h0,
      period: 3,
      clockMs: 0,
      elapsedMs: thirdEnds?.elapsedMs,
    });
    expect([homeFoulsIn(t, 3), homeFoulsIn(t, 4)]).toEqual([1, 1]);
  });

  it('refuses a period the game has not reached, and writes nothing', async () => {
    const t = await fourQuarters();
    const events = t.db.state.events.length;
    expect(await correct(t, [{ teamId: homeTeamId, personId: h0, fouls: 2 }], 5)).toEqual({
      ok: false,
      error: { code: 'period-not-played' },
    });
    expect(t.db.state.events.length).toBe(events);
  });
});
