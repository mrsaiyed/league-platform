import { describe, expect, it } from 'vitest';
import { checkLogoPng, logoMaxBytes } from './logo-png.ts';
import { madeUpPng, madeUpSvg } from './logo-png.test-helper.ts';

describe('checkLogoPng', () => {
  it('keeps a PNG at most 256 pixels a side and gives its size', () => {
    expect(checkLogoPng(madeUpPng(256, 256))).toEqual({ ok: true, width: 256, height: 256 });
    expect(checkLogoPng(madeUpPng(1, 40))).toEqual({ ok: true, width: 1, height: 40 });
  });

  it('refuses an SVG, a GIF, a JPEG and an empty file as not a PNG', () => {
    const gif = new TextEncoder().encode('GIF89a' + 'x'.repeat(60));
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(60).fill(0)]);
    for (const file of [madeUpSvg, gif, jpeg, new Uint8Array()]) {
      expect(checkLogoPng(file)).toEqual({ ok: false, code: 'logo-not-png' });
    }
  });

  it('refuses a PNG larger than 256 pixels, or of no size, by its header', () => {
    expect(checkLogoPng(madeUpPng(257, 10))).toEqual({ ok: false, code: 'logo-wrong-size' });
    expect(checkLogoPng(madeUpPng(10, 4000))).toEqual({ ok: false, code: 'logo-wrong-size' });
    expect(checkLogoPng(madeUpPng(0, 10))).toEqual({ ok: false, code: 'logo-wrong-size' });
    // A size past 2^31 is read whole, not as a negative number.
    expect(checkLogoPng(madeUpPng(0x80000010, 10))).toEqual({
      ok: false,
      code: 'logo-wrong-size',
    });
  });

  it('refuses a header whose size was changed after it was written (its checksum is false)', () => {
    const lying = madeUpPng(2000, 2000);
    // The width rewritten to 200 without the checksum: a false size.
    lying.set([0, 0, 0, 200], 16);
    expect(checkLogoPng(lying)).toEqual({ ok: false, code: 'logo-not-png' });
    expect(checkLogoPng(madeUpPng(10, 10, { crc: false }))).toEqual({
      ok: false,
      code: 'logo-not-png',
    });
  });

  it('refuses a file cut short (no IEND at its end)', () => {
    const png = madeUpPng(10, 10);
    expect(checkLogoPng(png.subarray(0, png.length - 1))).toEqual({
      ok: false,
      code: 'logo-not-png',
    });
  });

  it('refuses a file past 64 KB, and keeps one of exactly 64 KB', () => {
    const exact = madeUpPng(10, 10, { body: logoMaxBytes - 57 });
    expect(exact.length).toBe(logoMaxBytes);
    expect(checkLogoPng(exact)).toMatchObject({ ok: true });
    expect(checkLogoPng(madeUpPng(10, 10, { body: logoMaxBytes - 56 }))).toEqual({
      ok: false,
      code: 'logo-too-big',
    });
  });
});
