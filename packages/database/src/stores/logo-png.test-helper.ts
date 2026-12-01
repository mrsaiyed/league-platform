// A made-up PNG for the database's logo tests (step 2.274): a real signature, an IHDR
// header with its checksum, a little image data and IEND (core's logo-png.ts checks it).
import { pngCrc } from '@srleagues/core';

const uint32 = (n: number): number[] => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];

function chunk(type: string, data: readonly number[]): number[] {
  const typed = [...type].map((c) => c.charCodeAt(0)).concat(data);
  return [...uint32(data.length), ...typed, ...uint32(pngCrc(Uint8Array.from(typed)))];
}

export function madeUpPng(width: number, height: number, body = 16): Uint8Array {
  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', [...uint32(width), ...uint32(height), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', new Array<number>(body).fill(7)),
    ...chunk('IEND', []),
  ]);
}
