import { describe, expect, it } from 'vitest';
import { periodLabel } from './period-label.ts';

describe('the grid’s period names (step 2.341 fix, T-1068)', () => {
  it('names a period as the public game page does: quarters, halves, overtime', () => {
    expect([1, 4, 5, 6].map((p) => periodLabel(p, 4))).toEqual(['Q1', 'Q4', 'OT1', 'OT2']);
    expect([1, 2, 3].map((p) => periodLabel(p, 2))).toEqual(['Half 1', 'Half 2', 'OT1']);
  });
});
