// Fetches the US Census Bureau's newest Gazetteer files for ZIP Code Tabulation Areas and
// for Places from www2.census.gov, trims them and writes the two tables the travel adapter
// reads, with a README beside them (step 2.352, T-1092, T-1106):
//   packages/providers/src/travel/data/us-zip-centres.csv   zip,lat,lon
//   packages/providers/src/travel/data/us-town-centres.csv  name,state,lat,lon
// Latitude and longitude are kept to 4 decimals (about 11 metres). The files are public
// domain (a work of the US government, 17 U.S.C. section 105). A test pins each file's
// SHA-256, so a new edition is a deliberate change: run this script, then update the test.
//   node scripts/fetch-place-tables.mjs [--year=2026]
// Needs the `unzip` command. Nothing else is read or written.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'packages/providers/src/travel/data');
const base = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/';

/** The kinds of place the Census names end with ("Abbeville city", "Abanda CDP"). */
const typeWords = [
  'city and borough',
  'consolidated government',
  'unified government',
  'metro government',
  'metropolitan government',
  'urban county',
  'municipality',
  'corporation',
  'comunidad',
  'zona urbana',
  'borough',
  'village',
  'town',
  'city',
  'CDP',
];
const typePattern = new RegExp(`\\s+(?:${typeWords.join('|')})(?:\\s+\\(balance\\))?$`, 'u');

/** "Abbeville city" becomes "Abbeville"; a name with no kind at its end is kept whole. */
export function townName(census) {
  const name = census
    .trim()
    .replace(typePattern, '')
    .replace(/\s+\(balance\)$/u, '');
  return name.split(',')[0].trim();
}

/** Reads a pipe-separated Gazetteer text into rows by column name. */
export function readGazetteer(text) {
  const lines = text.split(/\r?\n/u).filter((line) => line.trim() !== '');
  const head = lines[0].split('|').map((cell) => cell.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split('|').map((cell) => cell.trim());
    return Object.fromEntries(head.map((key, index) => [key, cells[index] ?? '']));
  });
}

const fixed = (value) => Number(value).toFixed(4);

/** The two trimmed tables as text, from the two Gazetteer texts. */
export function trimTables(zctaText, placeText) {
  const zips = readGazetteer(zctaText)
    .filter((row) => /^\d{5}$/u.test(row.GEOID) && row.INTPTLAT !== '')
    .map((row) => `${row.GEOID},${fixed(row.INTPTLAT)},${fixed(row.INTPTLONG)}`)
    .sort();
  const towns = readGazetteer(placeText)
    .filter((row) => /^[A-Z]{2}$/u.test(row.USPS) && row.INTPTLAT !== '')
    .map((row) => ({
      name: townName(row.NAME),
      state: row.USPS,
      lat: fixed(row.INTPTLAT),
      lon: fixed(row.INTPTLONG),
    }))
    .filter((town) => town.name !== '')
    .sort((a, b) => (a.name + a.state).localeCompare(b.name + b.state, 'en'))
    .map((town) => `${town.name},${town.state},${town.lat},${town.lon}`);
  return {
    zipCsv: `zip,lat,lon\n${zips.join('\n')}\n`,
    townCsv: `name,state,lat,lon\n${towns.join('\n')}\n`,
    zipRows: zips.length,
    townRows: towns.length,
  };
}

const sha = (text) => createHash('sha256').update(text).digest('hex');
const kb = (text) => `${Math.round(Buffer.byteLength(text) / 1024)} KB`;

async function get(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

function unzipText(zip, name) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'place-tables-'));
  try {
    const file = path.join(folder, 'in.zip');
    fs.writeFileSync(file, zip);
    const run = spawnSync('unzip', ['-p', file, name], { maxBuffer: 1 << 28 });
    if (run.status !== 0) throw new Error(`unzip failed for ${name}: ${run.stderr}`);
    return run.stdout.toString('utf8');
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

async function main() {
  const asked = process.argv.find((arg) => arg.startsWith('--year='))?.slice(7);
  let year = asked;
  if (!year) {
    const listing = (await get(base)).toString('utf8');
    const years = [...listing.matchAll(/(\d{4})_Gazetteer\//gu)].map((match) => match[1]);
    year = years.sort().at(-1);
  }
  if (!year) throw new Error('no Gazetteer edition found');
  const folder = `${base}${year}_Gazetteer/`;
  const zctaName = `${year}_Gaz_zcta_national`;
  const placeName = `${year}_Gaz_place_national`;
  const zcta = unzipText(await get(`${folder}${zctaName}.zip`), `${zctaName}.txt`);
  const place = unzipText(await get(`${folder}${placeName}.zip`), `${placeName}.txt`);
  const { zipCsv, townCsv, zipRows, townRows } = trimTables(zcta, place);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'us-zip-centres.csv'), zipCsv);
  fs.writeFileSync(path.join(dataDir, 'us-town-centres.csv'), townCsv);
  const day = new Date().toISOString().slice(0, 10);
  const readme = `# The place tables

Two tables of the US Census Bureau's Gazetteer files, read only on the server by the place
finder (T-1092). Written by \`scripts/fetch-place-tables.mjs\`; do not edit by hand.

| File | From | Kept as | Rows | Size | SHA-256 |
| ---- | ---- | ------- | ---- | ---- | ------- |
| \`us-zip-centres.csv\` | ${year} Gazetteer, ZIP Code Tabulation Areas (\`${zctaName}\`) | \`zip,lat,lon\` | ${zipRows} | ${kb(zipCsv)} | \`${sha(zipCsv)}\` |
| \`us-town-centres.csv\` | ${year} Gazetteer, Places (\`${placeName}\`) | \`name,state,lat,lon\` | ${townRows} | ${kb(townCsv)} | \`${sha(townCsv)}\` |

- **Source:** ${folder}
- **Edition:** ${year}. **Fetched on:** ${day}.
- **Licence:** a work of the US government, in the public domain (17 U.S.C. section 105).
- **Trimmed:** latitude and longitude to 4 decimals (about 11 metres); the kind of place the
  Census adds to a name ("city", "town", "CDP") is dropped; a name is kept as the Census writes
  it up to its first comma.
- **Pinned:** \`packages/providers/src/travel/place-tables.test.ts\` holds each file's SHA-256, so
  a changed file is a deliberate change.
`;
  fs.writeFileSync(path.join(dataDir, 'README.md'), readme);
  console.log(`fetched ${year}: ${zipRows} ZIP rows, ${townRows} town rows`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(String(error.message ?? error));
    process.exit(1);
  });
}
