// Step 2.273 (list A, items 2 and 3): a game the old site kept with no day shows its day,
// never a time, and the "day not recorded" mark wherever it is listed (the schedule, the
// home cards and a team's page all draw a game's card through gameView) or opened (its
// page's board and line); and a finished game's box score shows minutes and 2-pointers
// when its season keeps them (S-239).
import type { GamePage, PublicGame } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { boardWhen, buildBoxScores, truthLine } from '../live-game/build-game.ts';
import { gameView } from './build-schedule.ts';

const league = { slug: 'practice-league' };
const clock = { today: '2026-11-30', now: '2026-11-30T12:00:00Z', timeZone: 'America/New_York' };
const team = (id: string) => ({ id, slug: id, name: id, color: null });
const game = (extra: Partial<PublicGame>): PublicGame => ({
  id: 'g1',
  number: null,
  startsAt: '2026-03-07T23:30:00Z',
  localDate: '2026-03-07',
  status: 'final',
  homeTeam: team('hawks'),
  awayTeam: team('bears'),
  homeScore: 4,
  awayScore: 6,
  overtimePeriods: 0,
  periods: 2,
  divisionName: null,
  venue: null,
  courtName: null,
  ...extra,
});

describe('a game whose day the old site never recorded (step 2.273)', () => {
  it('is listed with its day and the mark, never a time', () => {
    const marked = gameView(game({ dayNotRecorded: true }), clock, league, 'spring');
    expect(marked.whenText).toBe('Sat, Mar 7 (day not recorded)');
    expect(marked.whenText).not.toMatch(/\d:\d\d/);
    // A dated game keeps its time.
    expect(gameView(game({}), clock, league, 'spring').whenText).toMatch(/6:30\sPM/);
    const noDay = gameView(
      game({ dayNotRecorded: true, startsAt: null, localDate: null }),
      clock,
      league,
      'spring',
    );
    expect(noDay.whenText).toBe('Day not recorded');
  });

  it('is opened with its day only, on the board and in the line under the title', () => {
    expect(boardWhen('2026-03-07T23:30:00Z', clock.timeZone, 'scheduled', true)).toEqual({
      day: 'Sat, Mar 7',
    });
    expect(boardWhen('2026-03-07T23:30:00Z', clock.timeZone, 'scheduled')?.time).toBe('6:30 PM');
    const forfeit = { state: 'forfeit' } as Parameters<typeof truthLine>[2];
    const line = truthLine('2026-03-07T23:30:00Z', clock.timeZone, forfeit, null, true);
    expect(line).toBe('Was set for Saturday, March 7');
    expect(truthLine('2026-03-07T23:30:00Z', clock.timeZone, forfeit, null)).toMatch(/6:30\sPM/);
  });
});

describe("a finished game's box score with minutes and 2-pointers (step 2.273, S-239)", () => {
  const player = (seconds: number | null, stats: Record<string, number>) => ({
    name: 'Ada',
    jersey: '4',
    unnamed: false,
    played: true,
    seconds,
    stats,
  });
  // The season's statistics (statisticsKept): its named list when it has one (S-239).
  const page = (statKeys: readonly string[]): GamePage =>
    ({
      game: { recording: 'box-score', statKeys },
      boxScores: (['home', 'away'] as const).map((side) => ({
        side,
        name: side,
        playerLinesShown: true,
        totals: { points: 8, fg3: 0, fg2: 4, fg1: 0, fouls: 1 },
        playersPoints: 8,
        teamTurnovers: 0,
        players: [player(1500, { points: 8, fg3: 0, fg2: 4, fg1: 0, fouls: 1 }), player(null, {})],
      })),
    }) as unknown as GamePage;
  const tableOf = (built: ReturnType<typeof buildBoxScores>) => {
    if (built.kind !== 'tables') throw new Error(built.kind);
    const table = built.tables[0];
    if (table === undefined || table.players === null) throw new Error('no table');
    return table;
  };

  it('shows minutes and 2-pointers when the season names them', () => {
    const named = ['minutes', 'points', 'fg3', 'fg2', 'fg1', 'fouls'];
    const table = tableOf(buildBoxScores(page(named)));
    expect(table.columns.map((c) => c.label)).toEqual(['MIN', 'PTS', '3PM', '2PM', 'FTM', 'PF']);
    // Minutes and seconds, as saved (step 2.197).
    expect(table.players?.[0]?.cells['minutes']).toBe('25:00');
    expect(table.players?.[0]?.cells['fg2']).toBe(4);
    expect(table.totals['minutes']).toBe('25:00');
  });

  it('leaves both out when the season does not keep them, whatever the game recorded (M1)', () => {
    expect(tableOf(buildBoxScores(page(['points', 'fouls']))).columns.map((c) => c.label)).toEqual([
      'PTS',
      'PF',
    ]);
    const standard = tableOf(buildBoxScores(page(['points', 'fg3', 'fg1', 'fouls'])));
    expect(standard.columns.map((c) => c.label)).toEqual(['PTS', '3PM', 'FTM', 'PF']);
  });
});
