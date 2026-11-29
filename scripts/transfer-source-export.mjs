// `npm run transfer:source`: brings the source league's export (read by readSourceExport,
// step 2.78) into one unpublished league of a local test database, through the product's
// own commands (step 2.79). A thin script: it reads its options and the export's files,
// packages/database carries out the transfer, packages/core plans it and words the report.
// A dry run by default; --apply makes it, and a second --apply changes nothing (T-604).
//
// Made-up data only (T-201): it opens a database folder on this computer, never an address.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  describeSourceRead,
  describeSourceTransfer,
  readSourceExport,
  sourceExportLimits,
} from '@srleagues/core';
import { transferSourceExportInFolder } from '@srleagues/database';
import * as words from './transfer-source-export.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let values;
try {
  ({ values } = parseArgs({
    options: {
      from: { type: 'string' },
      league: { type: 'string' },
      as: { type: 'string' },
      db: { type: 'string' },
      apply: { type: 'boolean', default: false },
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
for (const name of ['from', 'league', 'as']) {
  if (values[name] === undefined) {
    console.error(words.missingOption(name));
    console.error(words.usage);
    process.exit(2);
  }
}
const from = path.resolve(values.from);
if (!fs.existsSync(from)) {
  console.error(words.notFound(from));
  process.exit(2);
}

/** The file's text, or only its size when it is over the limit (as the reader's script). */
function take(file, limit) {
  const size = fs.statSync(file).size;
  return size > limit ? { tooLargeBytes: size } : fs.readFileSync(file, 'utf8');
}
let input;
if (fs.statSync(from).isDirectory()) {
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
  input = {
    form: 'single',
    name: path.basename(from),
    file: take(from, sourceExportLimits.maxSingleFileBytes),
  };
}

const read = readSourceExport(input);
for (const line of describeSourceRead(read)) console.log(line);
if (read.data === null || read.problems.some((p) => p.level === 'file')) {
  console.error(words.readStopped);
  process.exit(1);
}

const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
const outcome = await transferSourceExportInFolder(databaseFolder, {
  league: values.league,
  actorEmail: values.as,
  data: read.data,
  waiting: read.waiting.map((w) => ({ table: w.table, rows: w.rows })),
  dryRun: !values.apply,
});
if (!outcome.ok) {
  console.error(words.problems[outcome.problem]);
  process.exit(1);
}
console.log('');
for (const line of describeSourceTransfer(outcome.plan, outcome.done, !values.apply)) {
  console.log(line);
}
console.log(words.databaseLine(path.resolve(databaseFolder)));
process.exit(outcome.done.refused.length === 0 ? 0 : 1);
