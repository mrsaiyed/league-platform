import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createPlaceFinder } from './place-finder.ts';
import { placeTableLoads, placeTables, readPlaceTables } from './place-tables.ts';

const data = (name: string) => fileURLToPath(new URL(`./data/${name}`, import.meta.url));
const sha = (name: string) =>
  createHash('sha256')
    .update(fs.readFileSync(data(name)))
    .digest('hex');

describe('the bundled place tables (T-1092)', () => {
  it('are the files fetched, pinned by their SHA-256 (a new edition is a deliberate change)', () => {
    expect(sha('us-zip-centres.csv')).toBe(
      '8ff0ea2bcc3e053b47cb54cf7d75228faee2707582eb83e8453770510321e2f0',
    );
    expect(sha('us-town-centres.csv')).toBe(
      '7f1f3d456906a63de244153f3d1492d5134462dccba1bf15952242daa8dec081',
    );
  });

  it('hold the rows the README says, with 4 decimals', () => {
    const readme = fs.readFileSync(data('README.md'), 'utf8');
    const zips = fs.readFileSync(data('us-zip-centres.csv'), 'utf8').trimEnd().split('\n');
    const towns = fs.readFileSync(data('us-town-centres.csv'), 'utf8').trimEnd().split('\n');
    expect(zips[0]).toBe('zip,lat,lon');
    expect(towns[0]).toBe('name,state,lat,lon');
    expect(readme).toContain(`| ${zips.length - 1} |`);
    expect(readme).toContain(`| ${towns.length - 1} |`);
    expect(readme).toMatch(/public domain/u);
    for (const line of [...zips.slice(1), ...towns.slice(1)]) {
      expect(line).toMatch(/,-?\d+\.\d{4},-?\d+\.\d{4}$/u);
    }
    expect(zips.length).toBeGreaterThan(33000);
    expect(towns.length).toBeGreaterThan(30000);
  });

  it('are read once per process, on the first look-up and never again', () => {
    const finder = createPlaceFinder();
    expect(placeTableLoads()).toBe(0);
    finder.find('90210');
    finder.find('Springfield');
    finder.find('Springfield, IL');
    expect(placeTableLoads()).toBe(1);
    expect(placeTables()).toBe(placeTables());
    expect(placeTableLoads()).toBe(1);
    // reading again on purpose is a different call and is not counted
    expect(readPlaceTables().zips.size).toBeGreaterThan(33000);
    expect(placeTableLoads()).toBe(1);
  });
});
