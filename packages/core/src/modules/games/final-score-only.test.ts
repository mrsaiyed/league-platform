// Step 2.291 (P7 §5.2, S-285, S-293): a league of a sport with no tracker takes the final
// score only. Live scoring and a box score are refused by the commands themselves, and the
// ways a page offers never include "Live"; a basketball league is unchanged.
import { describe, expect, it } from 'vitest';
import {
  editorGrant,
  game,
  gameUuid,
  memoryGames,
  ownerId,
  scorekeeperGrant,
  scorekeeperId,
} from './memory-games.test-helper.ts';
import { memoryScoring } from './memory-scoring.test-helper.ts';
import { scoringWays } from './scoring-ways.ts';
import { openScoringSession } from './commands/open-scoring-session.ts';
import { setBoxScore } from './commands/set-box-score.ts';
import { recordFinalScore } from './commands/record-final-score.ts';
import { getBoxScoreSheet } from './commands/get-box-score-sheet.ts';

const soccer = <T extends { db: { state: { seasons: { sportKey?: string }[] } } }>(made: T) => {
  for (const season of made.db.state.seasons) season.sportKey = 'soccer';
  return made;
};
const tablet = { gameId: gameUuid(1), deviceId: 'tablet' };
const sheet = {
  gameId: gameUuid(1),
  version: 1,
  homeScore: 1,
  awayScore: 0,
  lines: [],
};

describe('a sport with no tracker (step 2.291)', () => {
  it('refuses a live start, and a basketball league still opens it', async () => {
    const grants = [scorekeeperGrant, editorGrant];
    const made = soccer(memoryScoring({ games: [game(1)], grants }));
    expect(await openScoringSession(made.as(scorekeeperId), tablet, made.deps)).toEqual({
      ok: false,
      error: { code: 'final-score-only' },
    });
    expect(made.db.state.games[0]).toMatchObject({ status: 'scheduled' });
    const basketball = memoryScoring({ games: [game(1)], grants });
    const opened = await openScoringSession(basketball.as(scorekeeperId), tablet, basketball.deps);
    expect(opened.ok).toBe(true);
  });

  it('refuses a box score and keeps no lines', async () => {
    const made = soccer(memoryGames({ games: [game(1)] }));
    expect(await setBoxScore(made.as(ownerId), sheet, made.deps)).toEqual({
      ok: false,
      error: { code: 'final-score-only' },
    });
    expect(made.db.state.lines).toEqual([]);
    expect(made.events).toEqual([]);
  });

  it('still takes its final score', async () => {
    const made = soccer(memoryGames({ games: [game(1)] }));
    const result = await recordFinalScore(
      made.as(ownerId),
      { gameId: gameUuid(1), version: 1, homeScore: 1, awayScore: 0 },
      made.deps,
    );
    expect(result.ok).toBe(true);
    expect(made.db.state.games[0]).toMatchObject({ status: 'final', homeScore: 1, awayScore: 0 });
  });

  it('never offers "Live", only what is entered afterwards', () => {
    const today = {
      status: 'scheduled',
      startsAt: '2026-12-02T18:00:00Z',
      day: '2026-12-02',
      hasPlays: false,
      scoringOpened: false,
    };
    expect(scoringWays({ ...today, finalScoreOnly: true }, '2026-12-01')).toEqual({
      live: false,
      fill: true,
    });
    expect(scoringWays(today, '2026-12-01')).toEqual({ live: true, fill: true });
    // A game live when its league took such a sport: its final score, plays or not.
    const wasLive = { ...today, status: 'live', hasPlays: true, finalScoreOnly: true };
    expect(scoringWays(wasLive, '2026-12-01')).toEqual({ live: false, fill: true });
    expect(scoringWays({ ...wasLive, status: 'scheduled' }, '2026-12-01')).toEqual({
      live: false,
      fill: true,
    });
    expect(scoringWays({ ...today, status: 'live', hasPlays: true }, '2026-12-01')).toEqual({
      live: true,
      fill: false,
    });
  });

  it('takes the final score of a game live with plays, which basketball ends in the tracker', async () => {
    const live = { games: [game(1, { status: 'live' })], tracked: [gameUuid(1)] };
    const input = { gameId: gameUuid(1), version: 1, homeScore: 2, awayScore: 1 };
    const made = soccer(memoryGames(live));
    expect((await recordFinalScore(made.as(ownerId), input, made.deps)).ok).toBe(true);
    expect(made.db.state.games[0]).toMatchObject({ status: 'final', homeScore: 2, awayScore: 1 });
    const basketball = memoryGames(live);
    expect(await recordFinalScore(basketball.as(ownerId), input, basketball.deps)).toEqual({
      ok: false,
      error: { code: 'game-is-tracked' },
    });
  });

  it('gives a sheet with no players, lines or columns, never tracked', async () => {
    const live = { games: [game(1, { status: 'live' })], tracked: [gameUuid(1)] };
    const made = soccer(memoryGames(live));
    const read = await getBoxScoreSheet(made.as(ownerId), { gameId: gameUuid(1) }, made.deps);
    expect(read.ok && read.value).toMatchObject({
      finalScoreOnly: true,
      players: [],
      lines: [],
      statKeys: [],
      minutes: false,
      locked: null,
    });
    const basketball = memoryGames(live);
    const kept = await getBoxScoreSheet(
      basketball.as(ownerId),
      { gameId: gameUuid(1) },
      basketball.deps,
    );
    expect(kept.ok && kept.value).toMatchObject({ finalScoreOnly: false, locked: 'tracked' });
  });
});
