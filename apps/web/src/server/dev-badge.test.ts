import { describe, expect, it } from 'vitest';
import { devIndicatorsFor } from './dev-badge.ts';

describe('the dev badge on the practice start (step 2.273)', () => {
  it('is hidden when the start brings a source export', () => {
    expect(devIndicatorsFor(true)).toEqual({
      devIndicators: false,
    });
  });

  it("keeps the framework's own setting on every other start", () => {
    expect(devIndicatorsFor(false)).toEqual({});
  });
});
