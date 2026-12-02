import { describe, expect, it } from 'vitest';
import { siteNamesWrittenSmall } from './site-name-case.ts';

describe('an address typed with capitals (step 2.172)', () => {
  it("writes the site's own word small, and nothing else", () => {
    expect(siteNamesWrittenSmall('/North-Valley/Schedule')).toBe('/North-Valley/schedule');
    expect(siteNamesWrittenSmall('/north-valley/STANDINGS/')).toBe('/north-valley/standings/');
    expect(siteNamesWrittenSmall('/north-valley/Teams/Owls')).toBe('/north-valley/teams/Owls');
    expect(siteNamesWrittenSmall('/north-valley/Admin/Games')).toBe('/north-valley/admin/games');
    // A page of a program: the program's name is left as typed.
    expect(siteNamesWrittenSmall('/north-valley/Boys/Schedule')).toBe(
      '/north-valley/Boys/schedule',
    );
  });

  it('leaves an address with nothing to change alone', () => {
    expect(siteNamesWrittenSmall('/North-Valley')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/schedule')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/About')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/invitation/AbC123')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/Boys/Owls')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/admin/games/AbC')).toBeNull();
    expect(siteNamesWrittenSmall('/')).toBeNull();
  });

  it("never touches the site's own pages outside a league", () => {
    expect(siteNamesWrittenSmall('/Account/Teams')).toBeNull();
    expect(siteNamesWrittenSmall('/api/Schedule')).toBeNull();
    expect(siteNamesWrittenSmall('/_next/static/Schedule')).toBeNull();
  });
});
