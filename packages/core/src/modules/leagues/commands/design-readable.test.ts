// The one readable-design rule both design commands share (S-318, T-961, step 2.322), with
// its test beside it (step 2.334, T-1032).
import { contrastRatio, startingDesign, type DesignDocument } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { unreadableDesign } from './design-readable.ts';

describe('unreadableDesign', () => {
  it('lets the starting design through', () => {
    expect(unreadableDesign(startingDesign('clean-court'))).toBeNull();
  });

  it('names the first pair that cannot be read, its ratio, and a color that would read', () => {
    const design = startingDesign('clean-court');
    const bad: DesignDocument = {
      ...design,
      colors: { ...design.colors, text: design.colors.background },
    };
    const refused = unreadableDesign(bad);
    expect(refused).toMatchObject({ code: 'unreadable', pair: expect.stringContaining('text') });
    expect(refused?.ratio).toBeLessThan(4.5);
    expect(
      contrastRatio(refused?.suggestion ?? '#000000', bad.colors.background),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
