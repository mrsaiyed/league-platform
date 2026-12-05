// Made-up PNG files for the logo tests (step 2.274): a real signature, an IHDR header with
// its checksum, `body` bytes of image data, and IEND. `crc: false` writes a false checksum.
import { pngCrc } from './logo-png.ts';
import type { LogoRecord, LogosStore, LogosTx } from './logos.ts';
import type { TransactionRunner } from '../../command/index.ts';

const uint32 = (n: number): number[] => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];

/** One PNG chunk: its length, type, data and checksum (a false one when `crc` is false). */
export function chunk(type: string, data: readonly number[], crc = true): number[] {
  const typed = [...type].map((c) => c.charCodeAt(0)).concat(data);
  const sum = pngCrc(Uint8Array.from(typed));
  return [...uint32(data.length), ...typed, ...uint32(crc ? sum : sum ^ 1)];
}

export function madeUpPng(
  width: number,
  height: number,
  options: { readonly body?: number; readonly crc?: boolean } = {},
): Uint8Array {
  const header = [...uint32(width), ...uint32(height), 8, 6, 0, 0, 0];
  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', header, options.crc ?? true),
    ...chunk('IDAT', new Array<number>(options.body ?? 16).fill(7)),
    ...chunk('IEND', []),
  ]);
}

/** The PNG signature followed by these chunks, as they are given. */
export const pngOf = (...chunks: readonly (readonly number[])[]): Uint8Array =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunks.flat()]);

export const madeUpSvg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
);

/** A logos store in memory, and a runner that adds it to another runner's transaction. */
export function memoryLogos() {
  const kept: (LogoRecord & { png: Uint8Array })[] = [];
  /** The sponsors' logos (step 2.323), apart from the league's and the teams'. */
  const sponsorKept: { id: string; sponsorId: string; png: Uint8Array }[] = [];
  let next = 0;
  const store: LogosStore = {
    find: async (teamId) => kept.find((l) => l.teamId === teamId),
    put: async (logo) => {
      const at = kept.findIndex((l) => l.teamId === logo.teamId);
      if (at >= 0) kept.splice(at, 1);
      next += 1;
      const id = `01900000-0000-7000-8000-${String(next).padStart(12, '0')}`;
      kept.push({ id, ...logo });
      return id;
    },
    remove: async (teamId) => {
      const at = kept.findIndex((l) => l.teamId === teamId);
      if (at >= 0) kept.splice(at, 1);
      return at >= 0;
    },
    putSponsor: async (logo) => {
      const at = sponsorKept.findIndex((l) => l.sponsorId === logo.sponsorId);
      if (at >= 0) sponsorKept.splice(at, 1);
      next += 1;
      const id = `01900000-0000-7000-8000-${String(next).padStart(12, '0')}`;
      sponsorKept.push({ id, sponsorId: logo.sponsorId, png: logo.png });
      return id;
    },
    removeSponsor: async (sponsorId) => {
      const at = sponsorKept.findIndex((l) => l.sponsorId === sponsorId);
      if (at >= 0) sponsorKept.splice(at, 1);
      return at >= 0;
    },
  };
  const withLogos =
    <Tx extends Omit<LogosTx, 'logos'>>(
      runner: TransactionRunner<Tx>,
    ): TransactionRunner<Tx & LogosTx> =>
    (context, work) =>
      runner(context, (tx) => work({ ...tx, logos: store }));
  return { kept, sponsorKept, store, withLogos };
}
