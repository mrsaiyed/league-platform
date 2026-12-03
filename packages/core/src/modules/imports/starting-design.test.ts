// placePresetDesign (step 2.311, T-959): a kind's starting design replaces a draft design still
// as a kind started it, and never one the owner chose.
import { presetDesign, startingDesign, startingDesignWith } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { placePresetDesign } from './starting-design.ts';

const crest = { design: startingDesign('crest'), startingDesign: 'crest' };

describe('placePresetDesign', () => {
  it("writes the kind's design over an untouched one, and nothing when it is already there", () => {
    expect(placePresetDesign(crest, 'association')).toEqual({
      startingDesign: 'association',
      design: presetDesign('association'),
    });
    const association = { design: presetDesign('association'), startingDesign: 'association' };
    expect(placePresetDesign(association, 'crest')).toEqual({
      startingDesign: 'crest',
      design: startingDesign('crest'),
    });
    expect(placePresetDesign(association, 'association')).toBeUndefined();
    expect(placePresetDesign(crest, 'crest')).toBeUndefined();
  });

  it('compares with keys in any order, as jsonb keeps them', () => {
    const shuffled = Object.fromEntries(Object.entries(startingDesign('crest')).reverse());
    expect(
      placePresetDesign({ design: shuffled, startingDesign: 'crest' }, 'association'),
    ).toMatchObject({
      startingDesign: 'association',
    });
  });

  it("keeps the owner's own design: another starting design, their own colors, or one that does not pass", () => {
    for (const design of [
      startingDesign('midnight-gold'),
      startingDesignWith('crest', { primary: '#123456' }),
      { version: 1, base: 'neon' },
    ]) {
      expect(placePresetDesign({ design, startingDesign: 'crest' }, 'association')).toBeUndefined();
    }
  });
});
