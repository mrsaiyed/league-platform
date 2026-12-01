import { describe, expect, it } from 'vitest';
import { fittingLogo, LOGO_BYTES, LOGO_SIDE, logoSize } from './logo-from-picture.ts';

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

describe('fittingLogo (review M1): drawn smaller until the PNG fits 64 KB', () => {
  /** A drawing whose PNG has `bytesAt(side)` bytes, writing down each side asked. */
  const drawing = (bytesAt: (side: number) => number) => {
    const asked: number[] = [];
    const drawAt = async (most: number) => {
      asked.push(most);
      return new Blob([new Uint8Array(bytesAt(most))], { type: 'image/png' });
    };
    return { asked, drawAt };
  };

  it('keeps the largest drawing when it fits', async () => {
    const { asked, drawAt } = drawing(() => 5_000);
    const drawn = await fittingLogo(drawAt);
    expect(drawn.kind).toBe('ready');
    expect(asked).toEqual([256]);
  });

  it('draws a photo-like picture smaller until its PNG fits', async () => {
    // About four bytes a pixel, as random colours give: over 64 KB at 256 and 192 pixels.
    const { asked, drawAt } = drawing((side) => side * side * 4);
    const drawn = await fittingLogo(drawAt);
    expect(asked).toEqual([256, 192, 128]);
    expect(drawn.kind === 'ready' && drawn.png.size <= LOGO_BYTES).toBe(true);
    expect(drawn.kind === 'ready' && drawn.png.type).toBe('image/png');
  });

  it('says too big, before anything is sent, when even the smallest does not fit', async () => {
    const { asked, drawAt } = drawing(() => LOGO_BYTES + 1);
    expect(await fittingLogo(drawAt)).toEqual({ kind: 'too-big' });
    expect(asked).toEqual([256, 192, 128, 96, 64]);
  });

  it('says unreadable where the browser cannot draw it', async () => {
    expect(await fittingLogo(async () => null)).toEqual({ kind: 'unreadable' });
  });
});
