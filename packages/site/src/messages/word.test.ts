import { leagueTranslator } from './messages.ts';
import { describe, expect, it } from 'vitest';
import { word } from './word.ts';

const ownWords = {
  division: { one: 'Conference', many: 'Conferences' },
  round: { one: 'Week' },
  club: { many: 'Houses' },
} as const;

describe('word()', () => {
  it("gives a league's own word, singular and plural", () => {
    expect(word(ownWords, 'division')).toBe('Conference');
    expect(word(ownWords, 'division', { plural: true })).toBe('Conferences');
  });

  it('makes the plural from a singular set alone, and our singular for a plural set alone', () => {
    expect(word(ownWords, 'round', { plural: true })).toBe('Weeks');
    expect(word(ownWords, 'club', { plural: true })).toBe('Houses');
    expect(word(ownWords, 'club')).toBe('club');
  });

  it('gives ours for a word the league did not set, and for a league with nothing set', () => {
    expect(word(ownWords, 'teamLeader')).toBe('captain');
    expect(word({}, 'division', { plural: true })).toBe('divisions');
    expect(word(undefined, 'round')).toBe('round');
  });

  it('capitalises the first letter at the start of a sentence, and only then', () => {
    expect(word({}, 'teamLeader', { start: true })).toBe('Captain');
    expect(word({}, 'division', { plural: true, start: true })).toBe('Divisions');
    expect(word({ round: { one: 'week' } }, 'round', { start: true })).toBe('Week');
    expect(word({ round: { one: 'week' } }, 'round')).toBe('week');
  });

  it("uses another language's words when given them, and ours where it has none", () => {
    const catalog = { 'word.division.one': 'división' };
    expect(word({}, 'division', { catalog, start: true, locale: 'es' })).toBe('División');
    expect(word({}, 'round', { catalog })).toBe('round');
  });
});

describe('a translator in a league’s own words (T-778)', () => {
  it('words a role the way the invitation email names it', () => {
    const words = leagueTranslator('en', {
      teamLeader: { one: 'coach', many: 'coaches' },
      club: { one: 'school', many: 'schools' },
    });
    expect(words('role.captain')).toBe('Coach');
    expect(words('role.club_admin')).toBe('School admin');
    expect(leagueTranslator('en', undefined)('role.captain')).toBe('Captain');
  });
});
