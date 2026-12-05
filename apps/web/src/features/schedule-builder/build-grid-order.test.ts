// Step 2.322 (T-970): where a week with no day and no game (awards only, made by a
// transfer, step 2.317) sits in the admin's schedule: in its own week's place, not last.
import { describe, expect, it } from 'vitest';
import { buildGrid } from './build-grid.ts';

const round = (number: number, date: string | null) => ({
  id: `round-${number}`,
  number,
  label: null,
  date,
});

/** Only what the grid reads of a draft: its rounds, no games, no clashes. */
const viewOf = (rounds: ReturnType<typeof round>[]) =>
  ({ result: { rounds, games: [] }, clashes: [] }) as unknown as Parameters<typeof buildGrid>[0];

describe('the admin schedule’s order of rounds', () => {
  it('seats a week of awards only between the dated weeks around its number', () => {
    const grid = buildGrid(
      viewOf([round(3, '2027-01-24'), round(2, null), round(1, '2027-01-10')]),
      [],
      [],
    );
    expect(grid.rounds.map((r) => r.number)).toEqual([1, 2, 3]);
  });

  it('keeps a week with a game of no day after the dated ones', () => {
    const view = {
      result: {
        rounds: [round(1, '2027-01-10'), round(2, null), round(3, '2027-01-24')],
        games: [{ id: 'g', roundId: 'round-2', date: '', homeTeamId: 'a', awayTeamId: 'b' }],
      },
      clashes: [],
      undated: [{ id: 'g', roundId: 'round-2' }],
    } as unknown as Parameters<typeof buildGrid>[0];
    expect(buildGrid(view, [], []).rounds.map((r) => r.number)).toEqual([1, 3, 2]);
  });
});
