import { describe, expect, it } from 'vitest';
import { crc32, readZipFile, zipFile } from './zip-file.ts';

const text = (s: string) => new TextEncoder().encode(s);

describe('the export zip (T-553)', () => {
  it('computes the CRC-32 zip files use', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('holds every file it was given, in order, and reads back the same bytes', () => {
    const entries = [
      { name: 'teams.csv', bytes: text('a,b\r\n1,2\r\n') },
      { name: 'people.csv', bytes: text('naïve,ü\r\n') },
      { name: 'empty.csv', bytes: new Uint8Array() },
    ];
    const zip = zipFile(entries, new Date('2026-11-29T10:20:30Z'));
    expect(readZipFile(zip)).toEqual(entries);
    // The end record says three files, and where the directory starts.
    const end = new DataView(zip.buffer, zip.length - 22);
    expect(end.getUint32(0, true)).toBe(0x06054b50);
    expect(end.getUint16(10, true)).toBe(3);
  });

  it('refuses a damaged file', () => {
    const zip = zipFile([{ name: 'a.csv', bytes: text('abc') }], new Date('2026-11-29T00:00:00Z'));
    zip[30 + 'a.csv'.length] = 'x'.charCodeAt(0);
    expect(() => readZipFile(zip)).toThrow('a.csv is damaged.');
  });
});
