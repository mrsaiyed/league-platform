import { describe, expect, it } from 'vitest';
import { planStartedLeague, suggestedShortName } from './start-league-plan.ts';

describe('planStartedLeague', () => {
  it('suggests the short name from the name when it is left empty', () => {
    expect(suggestedShortName('Lakeside Schools')).toBe('lakeside-schools');
    expect(suggestedShortName('  Écoles du Lac! ')).toBe('ecoles-du-lac');
    expect(suggestedShortName('AB')).toBe('');
    expect(planStartedLeague({ name: ' Lakeside Schools ', shortName: '' })).toEqual({
      ok: true,
      plan: { name: 'Lakeside Schools', slug: 'lakeside-schools' },
    });
  });

  it('keeps a short name typed, in lower case', () => {
    expect(planStartedLeague({ name: 'Lakeside Schools', shortName: 'Lake-1' })).toEqual({
      ok: true,
      plan: { name: 'Lakeside Schools', slug: 'lake-1' },
    });
  });

  it('tells every problem at once, by the staff tool kinds', () => {
    expect(planStartedLeague({ name: '', shortName: 'a b' })).toEqual({
      ok: false,
      problems: [
        { field: 'name', problem: 'missing' },
        { field: 'shortName', problem: 'invalid' },
      ],
    });
    expect(planStartedLeague({ name: 'x'.repeat(121), shortName: 'admin' })).toEqual({
      ok: false,
      problems: [
        { field: 'name', problem: 'invalid' },
        { field: 'shortName', problem: 'blocked' },
      ],
    });
    expect(planStartedLeague({ name: 'Go', shortName: '' })).toEqual({
      ok: false,
      problems: [{ field: 'shortName', problem: 'missing' }],
    });
  });
});
