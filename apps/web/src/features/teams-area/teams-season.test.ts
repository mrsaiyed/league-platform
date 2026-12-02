import { describe, expect, it } from 'vitest';
import type { ManagedSeason } from '../../server/admin-teams.ts';
import { askedSeason, chooseTeamsSeason, namesPrograms } from './teams-season.ts';

const season = (slug: string, programId: string, isCurrent: boolean): ManagedSeason => ({
  id: `id-${slug}`,
  slug,
  name: slug,
  isCurrent,
  programId,
  programName: `Program ${programId}`,
  archived: false,
});
const boys = season('boys-2026', 'boys', true);
const girls = season('girls-2026', 'girls', true);
const boysOld = season('boys-2025', 'boys', false);

describe('which season Admin → Teams shows (step 2.293)', () => {
  it('shows the season asked, the second program’s too', () => {
    expect(chooseTeamsSeason([boys, girls, boysOld], 'girls-2026')).toEqual({
      kind: 'season',
      season: girls,
    });
    expect(chooseTeamsSeason([boys, girls, boysOld], 'boys-2025')).toEqual({
      kind: 'season',
      season: boysOld,
    });
  });

  it('says a season that is not theirs is not theirs, never another one instead', () => {
    // An admin limited to the boys' program asks for the girls' season.
    expect(chooseTeamsSeason([boys, boysOld], 'girls-2026')).toEqual({ kind: 'not-yours' });
    expect(chooseTeamsSeason([], 'girls-2026')).toEqual({ kind: 'not-yours' });
  });

  it('with none asked, shows the first current one, else the first', () => {
    expect(chooseTeamsSeason([boysOld, girls], undefined)).toEqual({
      kind: 'season',
      season: girls,
    });
    expect(chooseTeamsSeason([boysOld], undefined)).toEqual({ kind: 'season', season: boysOld });
    expect(chooseTeamsSeason([], undefined)).toEqual({ kind: 'none' });
  });

  it('reads the first ?season= given, and nothing from an empty one', () => {
    expect(askedSeason({ season: 'girls-2026' })).toBe('girls-2026');
    expect(askedSeason({ season: ['girls-2026', 'boys-2026'] })).toBe('girls-2026');
    expect(askedSeason({ season: '' })).toBeUndefined();
    expect(askedSeason({})).toBeUndefined();
  });

  it('names programs only to someone who manages more than one', () => {
    expect(namesPrograms([boys, boysOld])).toBe(false);
    expect(namesPrograms([boys, girls])).toBe(true);
  });
});
