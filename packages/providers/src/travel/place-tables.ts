// The two bundled place tables (US Census Gazetteer, T-1092), read once per process on the
// first look-up into memory. Nothing a page sends to the browser imports this file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type TownRow = {
  readonly name: string;
  readonly state: string;
  readonly lat: number;
  readonly lon: number;
};

export type PlaceTables = {
  /** A five-digit ZIP code to its centre. */
  readonly zips: ReadonlyMap<string, { readonly lat: number; readonly lon: number }>;
  /** A town's folded name to every town of that name, in the table's order. */
  readonly towns: ReadonlyMap<string, readonly TownRow[]>;
};

// The folder is worked out from the file's own place, not named as an asset: the web build
// must not try to bundle the tables (they are read from disk on the server, T-1092).
const dataFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');

/** A name as compared: no accents, no capitals, no full stops, single spaces. */
export function foldName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\./gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function dataLines(name: string): string[] {
  const text = fs.readFileSync(path.join(/* turbopackIgnore: true */ dataFolder, name), 'utf8');
  return text
    .split('\n')
    .slice(1)
    .filter((line) => line !== '');
}

/** Reads both tables from `data/`. Exported for the test that counts how often it runs. */
export function readPlaceTables(): PlaceTables {
  const zips = new Map<string, { readonly lat: number; readonly lon: number }>();
  for (const line of dataLines('us-zip-centres.csv')) {
    const [zip = '', lat = '', lon = ''] = line.split(',');
    zips.set(zip, { lat: Number(lat), lon: Number(lon) });
  }
  const towns = new Map<string, TownRow[]>();
  for (const line of dataLines('us-town-centres.csv')) {
    const [name = '', state = '', lat = '', lon = ''] = line.split(',');
    const key = foldName(name);
    const rows = towns.get(key) ?? [];
    rows.push({ name, state, lat: Number(lat), lon: Number(lon) });
    towns.set(key, rows);
  }
  return { zips, towns };
}

let loaded: PlaceTables | null = null;
let loads = 0;

/** The tables, read on the first call of the process and never again. */
export function placeTables(): PlaceTables {
  if (loaded === null) {
    loaded = readPlaceTables();
    loads += 1;
  }
  return loaded;
}

/** How many times the tables were read from disk in this process (a test counts it). */
export function placeTableLoads(): number {
  return loads;
}
