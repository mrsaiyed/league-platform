// The build check of step 2.139 (U-4, T5 §6, T-776): no message types "division", "round",
// "club" or "captain" (our word for a team leader, S-205) itself. It asks for the league's
// word with `{word:division}`, `{Word:rounds}` and the like, which the translator fills from
// the league's own words (translate.ts, word.ts), so a league that calls its divisions
// "Conference" never sees "Division". Runs with every other test of the build
// (`npm run verify`, `npm run test:units`).
import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { createTranslator } from './messages.ts';
import type { Catalog } from './translate.ts';

/** The only keys that may type one of the words, each with its reason. Keep it small. */
const allowed: Readonly<Record<string, string>> = {
  'word.': 'our own words themselves, which `word()` gives a league that set none',
  'adminSettings.words.':
    'the labels of the Words form, which name the word of ours a league replaces',
};

const typed = /\b(divisions?|rounds?|clubs?|captains?|team leaders?)\b/i;

/** The keys of `catalog` whose text types one of the words outside a placeholder. */
export function keysTypingLeagueWords(catalog: Catalog): string[] {
  return Object.entries(catalog)
    .filter(([key]) => !Object.keys(allowed).some((prefix) => key.startsWith(prefix)))
    .filter(([, text]) => typed.test(text.replace(/\{[^}]*\}/g, ' ')))
    .map(([key]) => key);
}

describe("the league's own words in messages", () => {
  it('no message types one of the words outside the wording helper', () => {
    expect(keysTypingLeagueWords(en)).toEqual([]);
  });

  it('fails on a word typed into a message', () => {
    const planted = {
      ...en,
      'planted.one': 'Pick a Division',
      'planted.two': 'Every {round}, week by Week, round by {word:round}',
      'planted.three': 'Ask the captains',
    };
    expect(keysTypingLeagueWords(planted)).toEqual(['planted.one', 'planted.two', 'planted.three']);
  });

  it('allows by name only key groups that exist and still type a word', () => {
    for (const prefix of Object.keys(allowed)) {
      const texts = Object.entries(en).filter(([key]) => key.startsWith(prefix));
      expect(texts.some(([, text]) => typed.test(text))).toBe(true);
    }
  });

  it("fills a message's words from the league's, and ours without", () => {
    const ours = createTranslator('en');
    expect(ours('schedule.allRounds')).toBe('All rounds');
    expect(ours('adminDivisions.title')).toBe('Divisions');
    const theirs = createTranslator('en', undefined, (key, plural, start) =>
      key === 'round' ? (start ? 'Week' : 'week') + (plural ? 's' : '') : key,
    );
    expect(theirs('schedule.allRounds')).toBe('All weeks');
    expect(theirs('schedule.roundName', { number: 3 })).toBe('Week 3');
  });
});
