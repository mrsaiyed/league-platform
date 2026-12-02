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

  it('refuses a name with a line break, a direction override or an invisible space (L5)', () => {
    for (const name of [
      'Lake\nside',
      'Lake\tside',
      'Lake\u202Eedisekal',
      'Lake\u2066side',
      'Lake\u200Fside',
      'Lake\u200Bside',
      'Lake\uFEFFside',
    ]) {
      expect(planStartedLeague({ name, shortName: 'lakeside' }), JSON.stringify(name)).toEqual({
        ok: false,
        problems: [{ field: 'name', problem: 'invalid' }],
      });
    }
    // The joiners real writing needs are kept, and so is any other letter.
    for (const name of [
      'می\u200Cخواهم League',
      'Family \u{1F468}\u200D\u{1F469}',
      'Ünïcode Lëague',
    ]) {
      expect(planStartedLeague({ name, shortName: 'lakeside' })).toMatchObject({ ok: true });
    }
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
