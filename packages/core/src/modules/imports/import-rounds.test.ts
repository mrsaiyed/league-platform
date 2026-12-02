import { describe, expect, it } from 'vitest';
import { importRounds, matchRound } from './import-rounds.ts';

const rounds = [
  { id: 'r1', number: 1, label: null, date: '2027-01-02' },
  { id: 'r2', number: 2, label: 'Rivalry Week', date: '2027-01-09' },
  { id: 'r3', number: 3, label: null, date: '2027-01-16' },
];

describe('which round a file’s round name means (step 2.237, S-265)', () => {
  it('matches a round by its name, capital letters ignored', () => {
    expect(matchRound(rounds, 'rivalry week')?.id).toBe('r2');
  });

  // Review M1: a generated round has no name of its own and is shown as "Round 3".
  it('matches a round with no name by its number: "3" or "Round 3", any case', () => {
    expect(matchRound(rounds, '3')?.id).toBe('r3');
    expect(matchRound(rounds, 'Round 3')?.id).toBe('r3');
    expect(matchRound(rounds, 'ROUND 1')?.id).toBe('r1');
    expect(matchRound(rounds, 'round2')).toBeUndefined();
    expect(matchRound(rounds, 'Week 3')).toBeUndefined();
    expect(matchRound(rounds, '4')).toBeUndefined();
  });

  it('lists the rounds it will add, once each, dated by their first game', () => {
    const planned = importRounds(rounds, [
      { round: 'Round 3', date: '2027-01-16' },
      { round: 'Playoffs', date: '2027-02-06' },
      { round: 'playoffs', date: '2027-01-30' },
      { round: null, date: '2027-01-20' },
      { round: '3', date: '2027-01-17' },
    ]);
    expect([...planned.matched]).toEqual([
      ['round 3', 'r3'],
      ['3', 'r3'],
    ]);
    expect(planned.added).toEqual([{ key: 'playoffs', label: 'Playoffs', date: '2027-01-30' }]);
  });
});
