// The server's own check of a logo (step 2.274, S-241, T-835): the browser redraws the
// chosen picture as a PNG at most 256 pixels a side, and the server keeps it only if it
// is truly that. It reads the file's own bytes, never its name or the type the browser
// claims: the PNG signature, the IHDR header (its width and height, and its checksum, so
// a header with a false size is refused), and the IEND chunk at the very end; the file is
// at most 64 KB. Anything else, an SVG above all (it can carry script), is refused.

/** The largest logo file kept, in bytes (64 KB). */
export const logoMaxBytes = 65536;

/** The largest width and height of a logo, in pixels. */
export const logoMaxSide = 256;

export type LogoPngRefusal = 'logo-not-png' | 'logo-too-big' | 'logo-wrong-size';

export type LogoPngCheck =
  | { readonly ok: true; readonly width: number; readonly height: number }
  | { readonly ok: false; readonly code: LogoPngRefusal };

const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// Length 13, then the type IHDR.
const ihdrStart = [0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52];
// Length 0, the type IEND and its fixed checksum.
const iend = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];

const crcTable: readonly number[] = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** The CRC-32 of a PNG chunk (its type and data), as the PNG standard defines it. */
export function pngCrc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const readUint32 = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] ?? 0) * 0x1000000 +
    ((bytes[at + 1] ?? 0) << 16) +
    ((bytes[at + 2] ?? 0) << 8) +
    (bytes[at + 3] ?? 0)) >>>
  0;

const startsWith = (bytes: Uint8Array, at: number, expected: readonly number[]): boolean =>
  expected.every((value, i) => bytes[at + i] === value);

/** Whether these bytes are a PNG logo the server keeps, and its size if so. */
export function checkLogoPng(bytes: Uint8Array): LogoPngCheck {
  if (bytes.length > logoMaxBytes) return { ok: false, code: 'logo-too-big' };
  // The signature, the IHDR chunk (8 + 13 + 4 bytes) and IEND at the least.
  if (bytes.length < 8 + 25 + iend.length) return { ok: false, code: 'logo-not-png' };
  if (!startsWith(bytes, 0, signature) || !startsWith(bytes, 8, ihdrStart)) {
    return { ok: false, code: 'logo-not-png' };
  }
  if (pngCrc(bytes.subarray(12, 29)) !== readUint32(bytes, 29)) {
    return { ok: false, code: 'logo-not-png' };
  }
  if (!startsWith(bytes, bytes.length - iend.length, iend)) {
    return { ok: false, code: 'logo-not-png' };
  }
  const width = readUint32(bytes, 16);
  const height = readUint32(bytes, 20);
  if (width < 1 || height < 1 || width > logoMaxSide || height > logoMaxSide) {
    return { ok: false, code: 'logo-wrong-size' };
  }
  return { ok: true, width, height };
}
