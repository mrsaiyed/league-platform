import { describe, expect, it } from 'vitest';
import {
  adminOfOtherProgramId,
  game,
  gameId,
  memoryStandings,
  otherProgramAdminGrant,
  otherSeasonId,
  ownerId,
  schedulerGrant,
  schedulerId,
  seasonId,
  teamId,
} from '../memory-standings.test-helper.ts';
import { markPlayoffRound } from './mark-playoff-round.ts';

const final = (n: number, home: number, away: number, homeScore: number, awayScore: number) =>
  game(n, home, away, {
    status: 'final',
    homeScore,
    awayScore,
    finalizedAt: '2026-12-20T20:00:00.000Z',
  });

const regularRound = '01900000-0000-7000-8000-000000000a01';
const lastRound = '01900000-0000-7000-8000-000000000a02';
const emptyRound = '01900000-0000-7000-8000-000000000a03';

// Week 1: team 1 beats 2 and team 3 beats 4. Week 2 (to be the playoffs): team 2 beats
// 1 twice and team 4 beats 3, and one game not played yet.
function season(more: Parameters<typeof memoryStandings>[0] = {}) {
  return memoryStandings({
    games: [
      final(1, 1, 2, 60, 50),
      final(2, 3, 4, 55, 40),
      final(3, 2, 1, 70, 30),
      final(4, 4, 3, 61, 60),
      final(5, 2, 1, 44, 43),
      game(6, 1, 3),
    ],
    rounds: [
      { id: regularRound, seasonId, gameIds: [gameId(1), gameId(2)] },
      { id: lastRound, seasonId, gameIds: [gameId(3), gameId(4), gameId(5), gameId(6)] },
      { id: emptyRound, seasonId, gameIds: [] },
    ],
    ...more,
  });
}

const record = (rows: readonly { teamId: string; wins: number; losses: number }[] | undefined) =>
  Object.fromEntries((rows ?? []).map((r) => [r.teamId, `${r.wins}-${r.losses}`]));

describe('markPlayoffRound', () => {
  it('moves the round to the playoffs with a reason, and the standings count week 1 only', async () => {
    const { db, deps, as } = season();
    const input = { seasonId, roundId: lastRound, playoff: true };
    // Three of its games are final: without a reason it is refused and nothing moves.
    expect(await markPlayoffRound(as(ownerId), input, deps)).toEqual({
      ok: false,
      error: { code: 'reason-needed', decided: 3 },
    });
    expect(db.state.games.some((g) => g.playoff === true)).toBe(false);

    const reason = 'Week 2 was the semifinals and the final.';
    const marked = await markPlayoffRound(as(ownerId), { ...input, reason }, deps);
    expect(marked).toMatchObject({ ok: true, value: { moved: 4, corrected: 3 } });
    expect(db.state.games.filter((g) => g.playoff === true).map((g) => g.id)).toEqual([
      gameId(3),
      gameId(4),
      gameId(5),
      gameId(6),
    ]);
    expect(record(db.state.rows[seasonId])).toEqual({
      [teamId(1)]: '1-0',
      [teamId(2)]: '0-1',
      [teamId(3)]: '1-0',
      [teamId(4)]: '0-1',
    });
    // Each decided game moved has its correction: the result unchanged, the reason kept.
    expect(db.state.corrections.map((c) => [c.gameId, c.reason])).toEqual([
      [gameId(3), reason],
      [gameId(4), reason],
      [gameId(5), reason],
    ]);
    expect(db.state.corrections[0]).toMatchObject({
      accountId: ownerId,
      before: { status: 'final', homeScore: 70, awayScore: 30 },
      after: { status: 'final', homeScore: 70, awayScore: 30 },
    });
    expect(db.state.activity).toEqual([
      expect.objectContaining({
        action: 'standings.mark_playoff_round',
        targetId: seasonId,
        details: { round: lastRound, playoff: true, moved: 4 },
      }),
    ]);

    // Taken off again, with a reason: the standings count both weeks once more.
    const back = await markPlayoffRound(
      as(ownerId),
      { ...input, playoff: false, reason: 'Marked by mistake.' },
      deps,
    );
    expect(back).toMatchObject({ ok: true, value: { moved: 4, corrected: 3 } });
    expect(db.state.games.some((g) => 'playoff' in g)).toBe(false);
    expect(record(db.state.rows[seasonId])).toEqual({
      [teamId(1)]: '1-2',
      [teamId(2)]: '2-1',
      [teamId(3)]: '1-1',
      [teamId(4)]: '1-1',
    });
    expect(db.state.corrections).toHaveLength(6);
  });

  it('marks and unmarks a round with no decided game freely, and again changes nothing', async () => {
    const { db, deps, as } = memoryStandings({
      games: [final(1, 1, 2, 60, 50), game(2, 3, 4), game(3, 1, 4)],
      rounds: [{ id: lastRound, seasonId, gameIds: [gameId(2), gameId(3)] }],
    });
    const input = { seasonId, roundId: lastRound, playoff: true };
    expect(await markPlayoffRound(as(ownerId), input, deps)).toMatchObject({
      ok: true,
      value: { moved: 2, corrected: 0 },
    });
    expect(await markPlayoffRound(as(ownerId), input, deps)).toMatchObject({
      ok: true,
      value: { moved: 0, corrected: 0 },
    });
    expect(db.state.games.filter((g) => g.playoff === true)).toHaveLength(2);
    expect(await markPlayoffRound(as(ownerId), { ...input, playoff: false }, deps)).toMatchObject({
      ok: true,
      value: { moved: 2 },
    });
    expect(db.state.games.some((g) => g.playoff === true)).toBe(false);
    expect(db.state.corrections).toEqual([]);
  });

  it('refuses a round of another season, a round with no games and bad input', async () => {
    const { db, deps, as } = season();
    const refused = async (input: Record<string, unknown>) =>
      markPlayoffRound(as(ownerId), { seasonId, playoff: true, ...input }, deps);
    expect(await refused({ roundId: emptyRound })).toEqual({
      ok: false,
      error: { code: 'round-has-no-games' },
    });
    expect(await refused({ roundId: teamId(9) })).toEqual({
      ok: false,
      error: { code: 'round-not-found' },
    });
    expect(await refused({ roundId: lastRound, seasonId: otherSeasonId })).toEqual({
      ok: false,
      error: { code: 'round-not-found' },
    });
    expect(await refused({ roundId: lastRound, seasonId: teamId(77) })).toMatchObject({
      ok: false,
      error: { code: 'season-not-found' },
    });
    expect(await refused({ roundId: 'nope' })).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(db.state.games.some((g) => g.playoff === true)).toBe(false);
  });

  it('in an archived season passes only with a reason', async () => {
    const { db, deps, as } = season({ archived: [seasonId] });
    const input = { seasonId, roundId: regularRound, playoff: true };
    expect(await markPlayoffRound(as(ownerId), input, deps)).toEqual({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(db.state.games.some((g) => g.playoff === true)).toBe(false);
    expect(
      await markPlayoffRound(as(ownerId), { ...input, reason: 'The record was wrong.' }, deps),
    ).toMatchObject({ ok: true, value: { moved: 2, corrected: 2 } });
  });

  it("needs schedule.publish at the season's program, in a league that is not read-only", async () => {
    const allowed = async (account: string, status = 'live') => {
      const { deps, as } = season({ status, grants: [schedulerGrant, otherProgramAdminGrant] });
      const input = { seasonId, roundId: lastRound, playoff: true, reason: 'Playoffs.' };
      return (await markPlayoffRound(as(account), input, deps)).ok;
    };
    expect(await allowed(ownerId)).toBe(true);
    // The scheduler publishes the schedule, so marks its playoff weeks (T-938).
    expect(await allowed(schedulerId)).toBe(true);
    expect(await allowed(adminOfOtherProgramId)).toBe(false);
    expect(await allowed(ownerId, 'archived')).toBe(false);
    expect(await allowed(ownerId, 'suspended')).toBe(false);
  });
});
