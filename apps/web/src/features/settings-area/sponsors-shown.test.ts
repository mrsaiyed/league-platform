import { describe, expect, it } from 'vitest';
import { sponsorsShown } from './sponsors-shown.ts';

describe('sponsorsShown (2.299 review, Low 2)', () => {
  it('draws nothing in a league with no season for a person who may not edit content league-wide', () => {
    const shown = sponsorsShown({
      seasons: 0,
      mayEditLeagueWide: false,
      blocks: [],
      refused: false,
    });
    expect(shown).toBeUndefined();
  });

  it('draws the empty panel in a league with no season for an editor of the whole league', () => {
    expect(
      sponsorsShown({ seasons: 0, mayEditLeagueWide: true, blocks: [], refused: false }),
    ).toEqual([]);
  });

  it('draws nothing when every season refused the read, and the blocks read otherwise', () => {
    expect(
      sponsorsShown({ seasons: 2, mayEditLeagueWide: false, blocks: [], refused: true }),
    ).toBeUndefined();
    expect(
      sponsorsShown({ seasons: 2, mayEditLeagueWide: true, blocks: ['a', 'b'], refused: false }),
    ).toEqual(['a', 'b']);
  });
});
