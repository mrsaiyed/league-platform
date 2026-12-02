import { describe, expect, it } from 'vitest';
import type { PublicSeason } from '../../server/public-stats.ts';
import { chooseSeason, isPastSeason } from './choose-season.ts';

const season = (id: string, isCurrent: boolean): PublicSeason => ({
  id,
  name: `Season ${id}`,
  slug: `season-${id}`,
  isCurrent,
});

describe('isPastSeason: the one rule of a past season (step 2.172, fix 1)', () => {
  it('with a current season, every other season is past and the current one is not', () => {
    const seasons = [season('fall', false), season('spring', true), season('old', false)];
    expect(isPastSeason(seasons, seasons[1])).toBe(false);
    expect(isPastSeason(seasons, seasons[0])).toBe(true);
    expect(isPastSeason(seasons, seasons[2])).toBe(true);
  });

  it('between seasons (none current), the newest is not past: the page shown without asking', () => {
    const seasons = [season('fall', false), season('spring', false)];
    const usual = chooseSeason(seasons, undefined);
    expect(usual?.id).toBe('fall');
    expect(isPastSeason(seasons, { id: 'fall' })).toBe(false);
    expect(isPastSeason(seasons, { id: 'spring' })).toBe(true);
  });

  it('no season, or no seasons at all, is never past', () => {
    expect(isPastSeason([season('a', true)], undefined)).toBe(false);
    expect(isPastSeason([], { id: 'a' })).toBe(false);
  });
});

describe('chooseSeason: a short name two programs share (step 2.293 fix 1, T-929)', () => {
  const girls = { ...season('girls', true), slug: '2026-27', program: 'girls' };
  const boys = { ...season('boys', true), slug: '2026-27', program: 'boys' };
  it('gives the one of a program the person manages, else the first: the newest', () => {
    expect(chooseSeason([girls, boys], '2026-27', (s) => s.program === 'boys')?.id).toBe('boys');
    expect(chooseSeason([girls, boys], '2026-27', (s) => s.program === 'girls')?.id).toBe('girls');
    expect(chooseSeason([girls, boys], '2026-27', () => false)?.id).toBe('girls');
    expect(chooseSeason([girls, boys], '2026-27')?.id).toBe('girls');
  });
});
