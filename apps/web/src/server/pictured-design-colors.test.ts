// The worked-out colors of the eight pictured designs, pinned exactly (step 2.190; the association's, step 2.311). A saved
// league keeps its chosen colors; everything else on its pages is worked out from them
// (derived-colors.ts, frame-look.ts). A change to that rule changes how every saved league
// looks, so it must be seen and meant: this test fails on any derived color, share or
// strength of a pictured design that moves. When a change is meant, look at the six
// designs' pictures (scripts/shots.mjs --design=<name>), then update the pins below.
import { designToCssVariables } from '@srleagues/site';
import { describe, expect, it } from 'vitest';
import { picturedDesign, picturedDesignKeys } from './stand-in-designs.ts';

/** Every variable that holds a color, or a share of one: what the rule works out. */
const workedOut = (vars: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(vars)
      .filter(([, value]) => /#[0-9a-fA-F]{3,8}\b|\d%|rgba?\(/.test(value))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );

describe('the worked-out colors of the pictured designs', () => {
  it('pictures eight designs', () => {
    expect(picturedDesignKeys).toEqual([
      'crest',
      'crest-light',
      'midnight-gold',
      'heritage-navy',
      'clean-court',
      'association',
      'pine',
      'ember',
    ]);
  });

  for (const key of picturedDesignKeys) {
    it(`keeps every worked-out color of ${key}`, () => {
      expect(workedOut(designToCssVariables(picturedDesign(key)))).toMatchSnapshot();
    });
  }
});
