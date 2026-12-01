import { describe, expect, it } from 'vitest';
import { LOGO_SIDE, logoSize } from './logo-from-picture.ts';

describe('logoSize (step 2.274)', () => {
  it('draws a large square picture at 256 pixels a side', () => {
    expect(logoSize(1200, 1200)).toEqual({ width: 256, height: 256 });
  });

  it('keeps the shape of a wide or a tall picture, no side above 256', () => {
    expect(logoSize(1000, 500)).toEqual({ width: 256, height: 128 });
    expect(logoSize(300, 900)).toEqual({ width: 85, height: 256 });
  });

  it('never enlarges a small picture', () => {
    expect(logoSize(40, 30)).toEqual({ width: 40, height: 30 });
  });

  it('draws a picture with no size of its own (an SVG) at the largest size', () => {
    expect(logoSize(0, 0)).toEqual({ width: LOGO_SIDE, height: LOGO_SIDE });
  });

  it('never gives a side of nothing, however thin the picture', () => {
    expect(logoSize(10000, 1)).toEqual({ width: 256, height: 1 });
  });
});
