import { describe, expect, it } from 'vitest';
import { inPlayOrder } from './play-order.ts';

const play = (id: string, period: number, elapsedMs: number) => ({ id, period, elapsedMs });

describe('inPlayOrder (step 2.341 fix, T-1067)', () => {
  it('puts a play saved last but stamped in an earlier period where it counts', () => {
    const saved = [
      play('q1-basket', 1, 60_000),
      play('q2', 2, 600_000),
      play('q4', 4, 1_900_000),
      play('moved-to-q1', 1, 600_000),
    ];
    expect(inPlayOrder(saved).map((p) => p.id)).toEqual(['q1-basket', 'moved-to-q1', 'q2', 'q4']);
  });

  it('keeps the saved order of plays at the same time, and of a game already in order', () => {
    const saved = [play('a', 1, 0), play('b', 1, 0), play('c', 1, 5), play('d', 2, 5)];
    expect(inPlayOrder(saved).map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps a list that is not all engine plays as it is saved', () => {
    const saved = [{ id: 'old', period: 2 }, play('x', 1, 0)];
    expect(inPlayOrder(saved)).toBe(saved);
  });
});
