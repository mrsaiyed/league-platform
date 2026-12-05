// Whether an awards page's document shows any award (fix round 1 of 2.307): when no awards
// block keeps a week, the page draws the `awards.empty` panel, not its heading alone.
import { defaultPages, type PageDocument } from '@srleagues/contracts';
import type { PublicAwardWeek } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { pageShowsAwards } from './index.ts';

const week = (roundNumber: number | null): PublicAwardWeek => ({
  roundNumber,
  roundLabel: null,
  awards: [{ typeName: 'Player of the week', winners: [{ kind: 'person', text: 'Ana One' }] }],
});
const roundsOnly = [week(1), week(2)];

describe('pageShowsAwards', () => {
  it('the default document shows every week there is', () => {
    expect(pageShowsAwards(defaultPages.awards, roundsOnly)).toBe(true);
  });

  it('a season-only block before any season award shows nothing', () => {
    const page: PageDocument = {
      sections: [{ id: 'awards', type: 'awards', options: { cadence: 'season' } }],
    };
    expect(pageShowsAwards(page, roundsOnly)).toBe(false);
    expect(pageShowsAwards(page, [...roundsOnly, week(null)])).toBe(true);
  });

  it('a text block alone shows no award', () => {
    const page: PageDocument = {
      sections: [{ id: 'intro', type: 'text', options: { body: 'Hello' } }],
    };
    expect(pageShowsAwards(page, roundsOnly)).toBe(false);
  });
});
