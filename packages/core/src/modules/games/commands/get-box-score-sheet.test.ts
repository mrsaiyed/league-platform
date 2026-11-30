import { describe, expect, it } from 'vitest';
import {
  awayTeamId,
  editorGrant,
  editorId,
  finalGame,
  game,
  gameUuid,
  homeTeamId,
  memoryGames,
  ownerId,
  rules,
  scorekeeperGrant,
  scorekeeperId,
  seasonId,
} from '../memory-games.test-helper.ts';
import { getBoxScoreSheet } from './get-box-score-sheet.ts';
import { setBoxScore } from './set-box-score.ts';

const personId = '01900000-0000-7000-8000-0000000d0001';
const roster = [
  {
    teamId: homeTeamId,
    personId,
    firstName: 'Ada',
    lastName: 'Lane',
    jerseyNumber: '4',
    left: false,
  },
  // A player of a team not in the game is not listed.
  {
    teamId: '01900000-0000-7000-8000-0000000a0009',
    personId: '01900000-0000-7000-8000-0000000d0009',
    firstName: 'Out',
    lastName: 'Side',
    jerseyNumber: null,
    left: false,
  },
];

describe('getBoxScoreSheet', () => {
  it("lists the game's players and its rules' stat columns, open to save", async () => {
    const { deps, as } = memoryGames({ games: [game(1)], roster });
    const sheet = await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(1) }, deps);
    expect(sheet).toMatchObject({
      ok: true,
      value: {
        game: { id: gameUuid(1), homeTeamId, awayTeamId },
        players: [roster[0]],
        lines: [],
        statKeys: ['points', 'fg3', 'fg1', 'fouls'],
        minutes: true,
        locked: null,
        allowTies: false,
      },
    });
  });

  it('says whether the rules that apply to the game allow a tie (step 2.186)', async () => {
    const { deps, as } = memoryGames({
      games: [game(1, { format: rules((r) => void (r.allowTies = true)) }), game(2)],
      roster,
    });
    for (const [n, allowTies] of [
      [1, true],
      [2, false],
    ] as const) {
      expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(n) }, deps)).toMatchObject({
        ok: true,
        value: { allowTies },
      });
    }
  });

  it('follows a points-only season, and keeps stats and minutes lines already hold', async () => {
    const { deps, as } = memoryGames({
      games: [
        finalGame(1, {
          format: rules((r) => {
            r.recording = 'box-score';
            r.statistics = 'points-only';
          }),
        }),
      ],
      roster,
      lines: [
        {
          gameId: gameUuid(1),
          teamId: homeTeamId,
          personId,
          played: true,
          secondsPlayed: 300,
          stats: { points: 4, rebounds: 2 },
        },
      ],
    });
    const sheet = await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(1) }, deps);
    expect(sheet).toMatchObject({
      ok: true,
      value: {
        statKeys: ['points', 'rebounds'],
        minutes: true,
        locked: 'decided',
        mayReopen: true,
      },
    });
  });

  it('offers reopening only to whom games.reopen_game would accept, never for a tracked game', async () => {
    const mayReopen = async (state: Parameters<typeof memoryGames>[0], who = ownerId) => {
      const { deps, as } = memoryGames(state);
      const sheet = await getBoxScoreSheet(as(who), { gameId: gameUuid(1) }, deps);
      return sheet.ok ? sheet.value.mayReopen : undefined;
    };
    // A game not yet decided has nothing to reopen.
    expect(await mayReopen({ games: [game(1)] })).toBe(false);
    // A scorekeeper may score but not correct.
    expect(
      await mayReopen({ games: [finalGame(1)], grants: [scorekeeperGrant] }, scorekeeperId),
    ).toBe(false);
    // A final game scored with the live tracker is corrected in the tracker.
    const tracked = { games: [finalGame(1)], tracked: [gameUuid(1)] };
    expect(await mayReopen(tracked)).toBe(false);
    const { deps, as } = memoryGames(tracked);
    expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(1) }, deps)).toMatchObject({
      value: { locked: 'tracked' },
    });
  });

  it('says whether the reader may correct games here, whatever the lock (step 2.154)', async () => {
    const mayCorrect = async (who: string) => {
      // A game decided by hand while it held plays: locked as tracked.
      const { deps, as } = memoryGames({
        games: [finalGame(1)],
        tracked: [gameUuid(1)],
        grants: [scorekeeperGrant],
      });
      const sheet = await getBoxScoreSheet(as(who), { gameId: gameUuid(1) }, deps);
      return sheet.ok ? [sheet.value.locked, sheet.value.mayCorrect] : undefined;
    };
    expect(await mayCorrect(ownerId)).toEqual(['tracked', true]);
    expect(await mayCorrect(scorekeeperId)).toEqual(['tracked', false]);
  });

  it('says a cancelled or tracked game cannot be saved here', async () => {
    const cancelled = memoryGames({ games: [game(1, { status: 'cancelled' })] });
    expect(
      await getBoxScoreSheet(cancelled.as(ownerId), { gameId: gameUuid(1) }, cancelled.deps),
    ).toMatchObject({ value: { locked: 'cancelled' } });
    const tracked = memoryGames({ games: [game(1)], tracked: [gameUuid(1)] });
    expect(
      await getBoxScoreSheet(tracked.as(ownerId), { gameId: gameUuid(1) }, tracked.deps),
    ).toMatchObject({ value: { locked: 'tracked' } });
  });

  it('says a postponed game cannot be saved here: it has not been played (step 2.158)', async () => {
    const { deps, as } = memoryGames({
      games: [game(1, { status: 'postponed' }), game(2, { status: 'cancelled' }), game(3)],
      grants: [scorekeeperGrant],
    });
    expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(1) }, deps)).toMatchObject({
      value: { locked: 'postponed', mayReopen: false, mayCallOff: true },
    });
    // Who may put it back is who may call it off (games.results): not a scorekeeper.
    expect(await getBoxScoreSheet(as(scorekeeperId), { gameId: gameUuid(2) }, deps)).toMatchObject({
      value: { locked: 'cancelled', mayCallOff: false },
    });
    expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(2) }, deps)).toMatchObject({
      value: { mayCallOff: true },
    });
    // Only asked of a game called off.
    expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(3) }, deps)).toMatchObject({
      value: { mayCallOff: false },
    });
  });

  it('answers a missing or binned game as not found, and refuses one who may not score', async () => {
    const { deps, as } = memoryGames({
      games: [game(1, { binned: true })],
      grants: [editorGrant],
      seasons: [{ id: seasonId, programId: 'p1', rules: rules() }],
    });
    expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(1) }, deps)).toEqual({
      ok: false,
      error: { code: 'game-not-found' },
    });
    expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(2) }, deps)).toEqual({
      ok: false,
      error: { code: 'game-not-found' },
    });
    expect(await getBoxScoreSheet(as(editorId), { gameId: gameUuid(1) }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
  });

  it('shows the sheet in an archived or suspended league, with nothing to change (T-519)', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { deps, as } = memoryGames({
        games: [finalGame(1), game(2, { status: 'cancelled' })],
        roster,
        grants: [scorekeeperGrant, editorGrant],
        status,
      });
      // The admin opens a final game's box score: the sheet, locked by the league's state,
      // offering no reopen, no correction and no putting back.
      expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(1) }, deps)).toMatchObject({
        ok: true,
        value: {
          game: { id: gameUuid(1) },
          players: [roster[0]],
          locked: status,
          mayReopen: false,
          mayCorrect: false,
          mayCallOff: false,
        },
      });
      expect(await getBoxScoreSheet(as(ownerId), { gameId: gameUuid(2) }, deps)).toMatchObject({
        value: { locked: status, mayCallOff: false },
      });
      // Those who could open it before still can in an archived league; in a suspended
      // one only the owner and admins, as the league itself opens only to them (S-126,
      // T-520). Those who could not still cannot.
      expect(
        await getBoxScoreSheet(as(scorekeeperId), { gameId: gameUuid(1) }, deps),
      ).toMatchObject(
        status === 'archived'
          ? { ok: true, value: { locked: status } }
          : { ok: false, error: { code: 'not-allowed' } },
      );
      expect(await getBoxScoreSheet(as(editorId), { gameId: gameUuid(1) }, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
      // Every change stays refused: saving the sheet of a game not yet decided.
      const open = memoryGames({ games: [game(3)], roster, status });
      expect(
        await setBoxScore(
          open.as(ownerId),
          { gameId: gameUuid(3), version: 1, homeScore: 50, awayScore: 40, lines: [] },
          open.deps,
        ),
      ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    }
  });
});
