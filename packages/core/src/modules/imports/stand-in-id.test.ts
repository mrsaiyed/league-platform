import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { standInId } from './stand-in-id.ts';

const game = '01900000-0000-7000-8000-000000000001';

describe('a stand-in id (T-770)', () => {
  it('is a UUID the door reads, the same on every run', () => {
    const id = standInId(game, 'away', 0);
    expect(z.uuid().safeParse(id).success).toBe(true);
    expect(id).toBe(standInId(game.toUpperCase(), 'away', 0));
  });

  it('differs by game, side and order', () => {
    const ids = new Set(
      [game, '01900000-0000-7000-8000-000000000002'].flatMap((g) =>
        (['home', 'away'] as const).flatMap((side) =>
          Array.from({ length: 15 }, (_, k) => standInId(g, side, k)),
        ),
      ),
    );
    expect(ids.size).toBe(2 * 2 * 15);
  });
});
