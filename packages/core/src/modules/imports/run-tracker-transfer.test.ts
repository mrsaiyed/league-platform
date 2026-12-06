// The run's own checks (step 2.58), on made-up values only. The run as a whole, against
// a database, is packages/database/src/transfers/transfer-tracker-games.test.ts.
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import { resultProblem, statisticNotKept, totalsProblem } from './run-tracker-transfer.ts';

describe('the result a transferred game ends with', () => {
  const tracker = { homeScore: 52, awayScore: 48 };

  it('is final with the tracker’s score', () => {
    expect(resultProblem({ status: 'final', homeScore: 52, awayScore: 48 }, tracker)).toBeNull();
  });

  it('is a problem when the game is not final here, or its score is another', () => {
    expect(resultProblem({ status: 'live', homeScore: 52, awayScore: 48 }, tracker)).toEqual({
      kind: 'result-differs',
      status: 'live',
      here: { home: 52, away: 48 },
      tracker: { home: 52, away: 48 },
    });
    expect(resultProblem({ status: 'final', homeScore: 50, awayScore: 48 }, tracker)).toEqual({
      kind: 'result-differs',
      status: 'final',
      here: { home: 50, away: 48 },
      tracker: { home: 52, away: 48 },
    });
    expect(resultProblem({ status: 'forfeit', homeScore: null, awayScore: null }, tracker)).toEqual(
      expect.objectContaining({ kind: 'result-differs', status: 'forfeit' }),
    );
  });
});

describe('a statistic the season does not keep, looked for before anything moves (T-392)', () => {
  const step = (type: string) => ({ input: { type } });
  const parts = [
    [step('lineup'), step('score')],
    [step('foul'), step('team-turnover')],
  ];

  it('is found in any part of the game, and named', () => {
    expect(statisticNotKept(parts, ['points', 'fouls'])).toBe('turnovers');
  });

  it('is not there when the season keeps it, or the game holds none', () => {
    expect(statisticNotKept(parts, ['points', 'fouls', 'turnovers'])).toBeUndefined();
    expect(statisticNotKept([[step('lineup'), step('score')]], [])).toBeUndefined();
  });
});

describe('each side’s Total here against the tracker’s (step 2.348)', () => {
  const line = (teamId: string, points: number, fouls: number) => ({
    playerId: `${teamId}-${points}-${fouls}`,
    teamId,
    jersey: '',
    appeared: true,
    points,
    fg1: 0,
    fg2: points / 2,
    fg3: 0,
    fouls,
    turnovers: 0,
    ms: 0,
  });
  const game = {
    homeTeamId: 'owls',
    awayTeamId: 'foxes',
    state: null,
    lines: [line('owls', 4, 1), line('owls', 2, 0), line('foxes', 6, 2)],
  };
  const home = { points: 6, fg1: 0, fg2: 3, fg3: 0, fouls: 1, turnovers: 0 };

  it('agrees when every count of both sides is the same, a count not given here being none', () => {
    expect(totalsProblem(game, { home, away: { points: 6, fg2: 3, fouls: 2 } })).toBeNull();
  });

  it('names the side, its tracker team and each count that differs', () => {
    expect(totalsProblem(game, { home, away: { points: 6, fg2: 3, fouls: 1 } })).toEqual({
      kind: 'totals-differ',
      side: 'away',
      trackerTeamId: 'foxes',
      differences: [{ what: 'fouls', tracker: 2, here: 1 }],
    });
    expect(totalsProblem(game, { home: { ...home, turnovers: 1 }, away: {} })).toEqual(
      expect.objectContaining({
        side: 'home',
        differences: [{ what: 'turnovers', tracker: 0, here: 1 }],
      }),
    );
  });

  it('counts a turnover the tracker charged to the team itself, as the game page does', () => {
    let state = basketball.newGame();
    const taps: basketball.Command[] = [
      { type: 'lineup', side: 'home', playerIds: ['h1', 'h2', 'h3', 'h4', 'h5'] },
      { type: 'lineup', side: 'away', playerIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
      { type: 'start' },
      { type: 'team-turnover', side: 'home' },
    ];
    for (const [i, tap] of taps.entries()) {
      state = basketball.apply(state, tap, { id: `c${i}`, now: 1_000 * (i + 1) });
    }
    const withTeamTurnover = { ...game, state };
    const away = { points: 6, fg2: 3, fouls: 2 };
    expect(totalsProblem(withTeamTurnover, { home: { ...home, turnovers: 1 }, away })).toBeNull();
    expect(totalsProblem(withTeamTurnover, { home, away })).toEqual(
      expect.objectContaining({
        side: 'home',
        differences: [{ what: 'turnovers', tracker: 1, here: 0 }],
      }),
    );
  });
});
