// `node scripts/check-source-totals.mjs`: after a source transfer (step 2.79), compares every
// team's record and every player's season totals on the platform with the export, counted
// the way the source counts them, and lists each difference in plain words (step 2.80).
// A thin script: it reads its options and the export's files; packages/database reads the
// platform's numbers and packages/core compares and words them. It only reads: it writes
// nothing unless --report <new file name>, a file made inside the export's folder, refused
// if the name is already there (as the reader's script does).
//
// Made-up data only (T-201): it opens a database folder on this computer, never an address.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  describeSourceRead,
  describeSourceTotalsCheck,
  readSourceExport,
  sourceExportLimits,
} from '@srleagues/core';
import { checkSourceTotalsInFolder } from '@srleagues/database';
import * as words from './check-source-totals.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let values;
try {
  ({ values } = parseArgs({
    options: {
      from: { type: 'string' },
      league: { type: 'string' },
      db: { type: 'string' },
      report: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
    strict: true,
  }));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(words.usage);
  process.exit(2);
}
if (values.help) {
  console.log(words.usage);
  process.exit(0);
}
for (const name of ['from', 'league']) {
  if (values[name] === undefined) {
    console.error(words.missingOption(name));
    console.error(words.usage);
    process.exit(2);
  }
}
if (values.report !== undefined) {
  const name = values.report;
  if (name === '' || name === '.' || name === '..' || name !== path.basename(name)) {
    console.error(words.reportName);
    process.exit(2);
  }
}
const from = path.resolve(values.from);
if (!fs.existsSync(from)) {
  console.error(words.notFound(from));
  process.exit(2);
}

/** The file's text, or only its size when it is over the limit (nothing huge is read). */
function take(file, limit) {
  const size = fs.statSync(file).size;
  return size > limit ? { tooLargeBytes: size } : fs.readFileSync(file, 'utf8');
}
let input;
let folder;
if (fs.statSync(from).isDirectory()) {
  folder = from;
  const names = fs
    .readdirSync(from)
    .filter((name) => /\.(json|csv)$/.test(name) && fs.statSync(path.join(from, name)).isFile());
  const total = names.reduce((sum, name) => sum + fs.statSync(path.join(from, name)).size, 0);
  const files = {};
  for (const name of names) {
    files[name] =
      total > sourceExportLimits.maxFolderBytes
        ? { tooLargeBytes: fs.statSync(path.join(from, name)).size }
        : take(path.join(from, name), sourceExportLimits.maxFileBytes);
  }
  input = { form: 'folder', files };
} else {
  folder = path.dirname(from);
  input = {
    form: 'single',
    name: path.basename(from),
    file: take(from, sourceExportLimits.maxSingleFileBytes),
  };
}

const target = values.report === undefined ? null : path.join(folder, values.report);
// Never replaces anything: a name already there (a file, a folder or a link, even one that
// leads nowhere) is refused before anything is read.
if (target !== null && fs.lstatSync(target, { throwIfNoEntry: false }) !== undefined) {
  console.error(words.reportExists(target));
  process.exit(2);
}

const read = readSourceExport(input);
if (read.data === null || read.problems.some((p) => p.level === 'file')) {
  for (const line of describeSourceRead(read)) console.log(line);
  console.error(words.readStopped);
  process.exit(2);
}

const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
const outcome = await checkSourceTotalsInFolder(databaseFolder, {
  league: values.league,
  data: read.data,
  waiting: read.waiting.map((w) => ({ table: w.table, rows: w.rows })),
});
if (!outcome.ok) {
  console.error(words.problems[outcome.problem]);
  process.exit(2);
}
const lines = [
  ...describeSourceTotalsCheck(outcome.check),
  words.databaseLine(path.resolve(databaseFolder)),
];
for (const line of lines) console.log(line);
if (target !== null) {
  try {
    // 'wx': create only; it fails on anything that already exists, a link included.
    fs.writeFileSync(target, `${lines.join('\n')}\n`, { flag: 'wx' });
    console.log(words.reportWritten(target));
  } catch (error) {
    if (error?.code === 'EEXIST') console.error(words.reportExists(target));
    else console.error(words.reportNotWritten(target));
    process.exit(2);
  }
}
process.exit(outcome.check.agrees ? 0 : 1);
