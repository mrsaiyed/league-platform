import type { AccessHolder, MyGame } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { buildGameRows } from './build-games-view.ts';

const owner: AccessHolder = { accountId: 'owner', isOwner: true, grants: [] };

const game = (over: Partial<MyGame>): MyGame => ({
  id: '01900000-0000-7000-8000-000000000001',
  seasonId: '01900000-0000-7000-8000-0000000000a1',
  programId: '01900000-0000-7000-8000-0000000000b1',
  divisionId: null,
  finalScoreOnly: false,
  homeTeamId: '01900000-0000-7000-8000-0000000000c1',
  awayTeamId: '01900000-0000-7000-8000-0000000000c2',
  startsAt: '2026-12-06T18:00:00.000Z',
  day: '2026-12-06',
  isToday: true,
  status: 'scheduled',
  homeScore: null,
  awayScore: null,
  overtimePeriods: null,
  recording: 'final-score',
  assignedToMe: false,
  scorable: true,
  inArchivedSeason: false,
  leagueScores: true,
  viewable: true,
  hasPlays: false,
  scoringOpened: false,
  version: 2,
  forfeitScore: { winner: 20, loser: 0 },
  ...over,
});

const rowOf = (over: Partial<MyGame>) => {
  const [row] = buildGameRows(
    [game(over)],
    { teams: {}, teamColors: {}, scorekeepers: {} },
    owner,
    new Map(),
    '2000-01-01',
  );
  if (row === undefined) throw new Error('no row');
  return row;
};

describe('buildGameRows', () => {
  it('offers the owner postpone and cancel on a game still to be played', () => {
    expect(rowOf({})).toMatchObject({ canScore: true, canPostpone: true, canCancel: true });
    expect(rowOf({ status: 'postponed' })).toMatchObject({ canCancel: true, canRestore: true });
  });

  it('offers no postpone, cancel or put back on a game reopened by a correction in an archived season, only its result (O-12, T-390)', () => {
    // Scorable: the owner's correction is open on it (T-389).
    expect(rowOf({ inArchivedSeason: true })).toMatchObject({
      canScore: true,
      canForfeit: true,
      canPostpone: false,
      canCancel: false,
    });
    expect(rowOf({ inArchivedSeason: true, status: 'postponed' })).toMatchObject({
      canCancel: false,
      canRestore: false,
    });
    expect(rowOf({ inArchivedSeason: true, status: 'cancelled' })).toMatchObject({
      canPutBack: false,
    });
  });

  it("links a final game's box score in an archived league, where nothing is scorable (T-519, U-9)", () => {
    const archived = { scorable: false, leagueScores: false, recording: 'box-score' } as const;
    expect(rowOf({ ...archived, status: 'final' })).toMatchObject({
      boxScoreLink: true,
      canScore: false,
      canCancel: false,
    });
    expect(rowOf({ ...archived, status: 'forfeit' }).boxScoreLink).toBe(true);
    // Not a game still to play, and not for whoever may not view it (T-520).
    expect(rowOf({ ...archived, status: 'scheduled' }).boxScoreLink).toBe(false);
    expect(rowOf({ ...archived, status: 'final', viewable: false }).boxScoreLink).toBe(false);
  });

  it("links a tracked game's page and a called-off game's in a read-only league only (step 2.327, S-356)", () => {
    const readOnly = { scorable: false, leagueScores: false, viewable: true } as const;
    expect(rowOf({ ...readOnly, status: 'final', recording: 'live' }).boxScoreLink).toBe(true);
    expect(rowOf({ ...readOnly, status: 'cancelled', recording: 'live' }).boxScoreLink).toBe(true);
    expect(rowOf({ ...readOnly, status: 'postponed', recording: 'final-score' }).boxScoreLink).toBe(
      true,
    );
    // A final score only has no sheet; whoever may not view it is given no link (T-520).
    expect(rowOf({ ...readOnly, status: 'final', recording: 'final-score' }).boxScoreLink).toBe(
      false,
    );
    expect(
      rowOf({ ...readOnly, status: 'final', recording: 'live', viewable: false }).boxScoreLink,
    ).toBe(false);
    // In a working league these pages are reached as before, by reopening or putting back.
    const working = { scorable: true, leagueScores: true, viewable: true } as const;
    expect(rowOf({ ...working, status: 'final', recording: 'live' }).boxScoreLink).toBe(false);
    expect(rowOf({ ...working, status: 'cancelled', recording: 'live' }).boxScoreLink).toBe(false);
  });

  it("shows an archived season's decided game how it is corrected, but nothing in an archived league (O-12, T-381, U-9)", () => {
    const correct = { kind: 'correct', door: 'by-hand', until: null } as const;
    const decided = { status: 'final', scorable: false, inArchivedSeason: true } as const;
    const rows = (leagueScores: boolean) =>
      buildGameRows(
        [game({ ...decided, leagueScores })],
        { teams: {}, teamColors: {}, scorekeepers: {} },
        owner,
        new Map([[game({}).id, correct]]),
        '2000-01-01',
      );
    expect(rows(true)[0]?.reopen).toEqual(correct);
    expect(rows(false)[0]?.reopen).toBeUndefined();
  });
});
