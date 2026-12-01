import { describe, expect, it } from 'vitest';
import { checkLogoPng, logoMaxBytes } from './logo-png.ts';
import { chunk, madeUpPng, madeUpSvg, pngOf } from './logo-png.test-helper.ts';

const text = (value: string): number[] => [...new TextEncoder().encode(value)];
const ihdr = chunk('IHDR', [0, 0, 0, 10, 0, 0, 0, 10, 8, 6, 0, 0, 0]);
const idat = chunk('IDAT', new Array<number>(16).fill(7));
const iend = chunk('IEND', []);
const html = text('<html><script>alert(1)</script></html>');
const notPng = { ok: false, code: 'logo-not-png' };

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

  it('walks every chunk: keeps ancillary ones, refuses bytes that are not chunks', () => {
    expect(checkLogoPng(pngOf(ihdr, idat, iend))).toMatchObject({ ok: true });
    // Ancillary chunks (lower-case first letter) a reader may skip are kept.
    expect(checkLogoPng(pngOf(ihdr, chunk('tEXt', html), idat, idat, iend))).toMatchObject({
      ok: true,
    });
    // The review's case: the header, 38 bytes of a page that are no chunk, and IEND (83 bytes).
    const raw = Uint8Array.from([...ihdr, ...text('<html><script>alert(1)</script></html>')]);
    expect(pngOf([...raw], iend)).toHaveLength(83);
    expect(checkLogoPng(pngOf([...raw], iend))).toEqual(notPng);
  });

  it('refuses a critical chunk the PNG standard does not define, and a type that is no name', () => {
    expect(checkLogoPng(pngOf(ihdr, chunk('HTML', html), idat, iend))).toEqual(notPng);
    expect(checkLogoPng(pngOf(ihdr, chunk('PLTE', [0, 0, 0]), idat, iend))).toMatchObject({
      ok: true,
    });
    expect(checkLogoPng(pngOf(ihdr, chunk('t<Xt', html), idat, iend))).toEqual(notPng);
  });

  it('refuses a chunk whose length runs past the file, or whose checksum is false', () => {
    const long = chunk('tEXt', html);
    long.splice(0, 4, 0, 0, 0xff, 0xff);
    expect(checkLogoPng(pngOf(ihdr, long, idat, iend))).toEqual(notPng);
    expect(checkLogoPng(pngOf(ihdr, chunk('tEXt', html, false), idat, iend))).toEqual(notPng);
    expect(checkLogoPng(pngOf(ihdr, chunk('IDAT', [1, 2, 3], false), iend))).toEqual(notPng);
  });

  it('refuses IHDR twice, no IDAT, and anything after the first IEND', () => {
    expect(checkLogoPng(pngOf(ihdr, idat, ihdr, iend))).toEqual(notPng);
    expect(checkLogoPng(pngOf(ihdr, iend))).toEqual(notPng);
    expect(checkLogoPng(pngOf(ihdr, chunk('tEXt', html), iend))).toEqual(notPng);
    expect(checkLogoPng(pngOf(ihdr, idat, iend, chunk('tEXt', html), iend))).toEqual(notPng);
  });
});
