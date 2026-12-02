// A kept award name over the note's 120 characters (step 2.282, fix 1, M4): cut to 120,
// never through a character's middle, and the report says so; a shorter one is kept whole.
import { describe, expect, it } from 'vitest';
import { awardNoteMax, cutKeptName } from './plan-source-transfer.ts';
import { notPlacedInWords } from './source-transfer-words.ts';

describe('cutKeptName (fix 1, M4)', () => {
  it('keeps a name of 120 or fewer whole and cuts a longer one to 120', () => {
    expect(cutKeptName('Made-up Name')).toBe('Made-up Name');
    const long = 'Made-up '.repeat(30);
    const cut = cutKeptName(long);
    expect(cut.length).toBeLessThanOrEqual(awardNoteMax);
    expect(long.startsWith(cut)).toBe(true);
    const emoji = `${'a'.repeat(119)}😀b`;
    expect(cutKeptName(emoji)).toBe('a'.repeat(119));
  });

  it('says in the report that the name was cut', () => {
    expect(
      notPlacedInWords({
        kind: 'award-name-cut',
        season: 'Made-up 2025',
        week: 3,
        award: 'MVP',
        limit: awardNoteMax,
      }),
    ).toBe(
      'In Made-up 2025, week 3, MVP: the name kept is longer than 120 characters: only its first 120 are kept.',
    );
  });
});
