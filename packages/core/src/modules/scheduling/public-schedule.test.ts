import { describe, expect, it } from 'vitest';
import {
  compareRounds,
  inRoundOrder,
  placeRounds,
  type PublicGame,
  type RoundToPlace,
} from './public-schedule.ts';

const team = { id: 't', slug: 't', name: 'T', color: null };
function game(localDate: string | null): PublicGame {
  return {
    id: `g-${String(localDate)}`,
    number: null,
    startsAt: null,
    localDate,
    status: 'scheduled',
    homeTeam: team,
    awayTeam: team,
    homeScore: null,
    awayScore: null,
    overtimePeriods: null,
    periods: 2,
    divisionName: null,
    venue: null,
    courtName: null,
  };
}
const round = (
  number: number,
  date: string | null,
  days: (string | null)[] = [],
): RoundToPlace => ({
  id: `r${number}`,
  number,
  label: null,
  date,
  games: days.map(game),
});

describe('placeRounds', () => {
  it('marks past rounds, the first open one as current, and the rest upcoming, in round order', () => {
    const placed = placeRounds(
      [round(3, '2026-12-01'), round(1, '2026-11-01'), round(2, '2026-11-10', ['2026-11-12'])],
      '2026-11-11',
    );
    expect(placed.map((r) => [r.number, r.phase])).toEqual([
      [1, 'past'],
      [2, 'current'],
      [3, 'upcoming'],
    ]);
  });

  it('keeps a round open through the last day of its games', () => {
    const placed = placeRounds([round(1, '2026-11-01', ['2026-11-08'])], '2026-11-08');
    expect(placed[0]?.phase).toBe('current');
  });

  it('has no current round when every dated round is over, and treats undated rounds as upcoming', () => {
    const placed = placeRounds([round(1, '2026-01-01'), round(2, null)], '2026-11-08');
    expect(placed.map((r) => r.phase)).toEqual(['past', 'upcoming']);
  });

  it('says nothing for an empty season', () => {
    expect(placeRounds([], '2026-11-08')).toEqual([]);
  });
});

describe('the order of rounds (S-61)', () => {
  it('lists rounds by date, not by number: a round added later and dated in the middle sits there', () => {
    const rounds = [
      { number: 1, date: '2027-01-10' },
      { number: 3, date: '2027-01-24' },
      { number: 4, date: '2027-01-17' },
    ];
    expect(inRoundOrder(rounds).map((r) => r.number)).toEqual([1, 4, 3]);
  });

  it('puts rounds with no date after the dated ones, and rounds of one date by number', () => {
    const rounds = [
      { number: 1, date: null },
      { number: 5, date: '2027-01-17' },
      { number: 2, date: '2027-01-17' },
      { number: 3, date: '2027-01-10' },
      { number: 0, date: null },
    ];
    expect(inRoundOrder(rounds).map((r) => r.number)).toEqual([3, 2, 5, 0, 1]);
    expect(compareRounds({ number: 2, date: null }, { number: 9, date: '2099-01-01' })).toBe(1);
  });

  it('gives the public schedule its rounds in date order, the current one the first open by date', () => {
    const placed = placeRounds(
      [
        round(1, '2027-01-10'),
        round(3, '2027-01-24'),
        round(4, '2027-01-17'),
        round(2, null, [null]),
      ],
      '2027-01-12',
    );
    expect(placed.map((r) => [r.number, r.phase])).toEqual([
      [1, 'past'],
      [4, 'current'],
      [3, 'upcoming'],
      [2, 'upcoming'],
    ]);
  });

  // Step 2.322 (T-970): a week only its awards hold has no day and no game.
  it('seats a week with no day and no game in its own week, not at the end and never as current', () => {
    const placed = placeRounds(
      [round(1, '2027-01-10'), round(4, '2027-01-24'), round(2, null), round(3, '2027-01-17')],
      '2027-01-18',
    );
    expect(placed.map((r) => [r.number, r.phase])).toEqual([
      [1, 'past'],
      [2, 'upcoming'],
      [3, 'past'],
      [4, 'current'],
    ]);
  });

  it('seats such weeks first, last or together by their numbers, and keeps weeks with games after the dated ones', () => {
    const ids = (rounds: readonly RoundToPlace[]) => inRoundOrder(rounds).map((r) => r.number);
    expect(ids([round(2, '2027-01-10'), round(1, null)])).toEqual([1, 2]);
    expect(ids([round(1, '2027-01-10'), round(2, '2027-01-17'), round(5, null)])).toEqual([
      1, 2, 5,
    ]);
    expect(
      ids([round(5, '2027-01-24'), round(4, null), round(1, '2027-01-10'), round(3, null)]),
    ).toEqual([1, 3, 4, 5]);
    // A round with a game of no day is still an undated round after the dated ones (S-61).
    expect(ids([round(1, '2027-01-10'), round(3, '2027-01-24'), round(2, null, [null])])).toEqual([
      1, 3, 2,
    ]);
    // Callers with no games to give keep the old order.
    expect(
      inRoundOrder([
        { number: 2, date: null },
        { number: 1, date: '2027-01-10' },
      ]).map((r) => r.number),
    ).toEqual([1, 2]);
  });
});
