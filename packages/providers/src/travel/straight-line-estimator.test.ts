import { describe, expect, it } from 'vitest';
import { createStraightLineEstimator, straightLineMiles } from './straight-line-estimator.ts';

describe('the straight-line travel estimator (T-1091)', () => {
  it('puts two points 1 degree of latitude apart 69.1 miles apart', () => {
    expect(straightLineMiles({ lat: 31, lon: -96 }, { lat: 32, lon: -96 })).toBeCloseTo(69.1, 1);
  });

  it("puts the design's Vantmesa Collegiate and Rushfennel STEM 76.6 miles apart", () => {
    const miles = straightLineMiles(
      { lat: 31.2159, lon: -96.0919 },
      { lat: 31.071, lon: -97.3757 },
    );
    expect(Math.abs(miles - 76.6)).toBeLessThanOrEqual(0.2);
  });

  it('answers one estimate for each pair, in order, with no minutes', () => {
    const answers = createStraightLineEstimator().estimate([
      { from: { lat: 0, lon: 0 }, to: { lat: 0, lon: 0 } },
      { from: { lat: 31, lon: -96 }, to: { lat: 32, lon: -96 } },
    ]);
    expect(answers).toHaveLength(2);
    expect(answers[0]).toEqual({ miles: 0, minutes: null, kind: 'straight-line' });
    expect(answers[1]?.miles).toBeCloseTo(69.1, 1);
    expect(answers[1]?.minutes).toBeNull();
    expect(createStraightLineEstimator().estimate([])).toEqual([]);
  });
});
