// The address a saved setting goes back to (T-1143, step 2.363): the season picked on Season
// settings is kept, through the address helper's own `season` value.
import { describe, expect, it } from 'vitest';
import { sectionAddress } from './section-address.ts';

const league = {
  id: '01900000-0000-7000-8000-000000000001',
  slug: 'north-valley',
  customDomain: null,
} as never;

describe('sectionAddress', () => {
  it('keeps the season picked, and the open section', () => {
    const at = new URL(sectionAddress(league, 'season', { season: 'winter-2027' }), 'http://x');
    expect(at.pathname).toBe('/north-valley/admin/season');
    expect(at.searchParams.get('season')).toBe('winter-2027');
    expect(at.searchParams.get('section')).toBe('season');
  });

  it('has no season when none was picked', () => {
    const at = new URL(sectionAddress(league, 'season'), 'http://x');
    expect(at.searchParams.has('season')).toBe(false);
  });
});
