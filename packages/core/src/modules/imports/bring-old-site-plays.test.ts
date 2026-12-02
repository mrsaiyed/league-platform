// Step 2.284, fix round 1: the command keeps a play only in the reader's own keys, so no
// caller can keep a string (a name) beside a play.
import { describe, expect, it } from 'vitest';
import { oldSitePlayInput } from './bring-old-site-plays.ts';

const PERSON = '00000000-0000-4000-8000-000000000002';
const play = { id: 'old-3', type: 'score', side: 'home', period: 1, clockMs: 60000, at: 3000 };
const parse = (plays: unknown[]) => ({
  success: plays.every((p) => oldSitePlayInput.safeParse(p).success),
});

describe('imports.bring_old_site_plays input', () => {
  it('takes a play in the reader’s keys', () => {
    expect(parse([{ ...play, playerId: PERSON, points: 2 }]).success).toBe(true);
    expect(parse([{ id: 'old-9', type: 'period', period: 2, clockMs: null }]).success).toBe(true);
  });

  it('refuses any other key, a free-text type and a period above 20', () => {
    expect(parse([{ ...play, playerId: PERSON, points: 2, name: 'Made-up Name' }]).success).toBe(
      false,
    );
    expect(parse([{ ...play, type: 'Made-up Name' }]).success).toBe(false);
    expect(parse([{ ...play, period: 21 }]).success).toBe(false);
    expect(parse([{ ...play, id: 'Made-up Name' }]).success).toBe(false);
  });
});
