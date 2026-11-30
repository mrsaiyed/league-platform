// `node scripts/check-source-totals.mjs`: after a source transfer (step 2.79), compares every
// team's record and every player's season totals on the platform with the export, counted
// the way the source counts them, and lists each difference in plain words (step 2.80).
// A thin script: it reads its options and the export's files; packages/database reads the
// platform's numbers and packages/core compares and words them. It only reads: it writes
// nothing unless --report <new file name>, a file made inside the export's folder, refused
// if the name is already there (as the reader's script does).
//
// Where: a database folder on this computer, or with --hosted a hosted database reached as
// the transfer reaches it (step 2.258, transfer-hosted-source.mjs): settings only from this
// terminal, checked before anything connects. It asks nothing there: it only reads. It
// never prints an error's message. Made-up data only until the founder's own run (T-201).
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
import {
  checkSourceTotals,
  checkSourceTotalsInFolder,
  openLeagueMakingTarget,
} from '@srleagues/database';
import { trackerProjectFor } from '@srleagues/providers';
import * as words from './check-source-totals.messages.mjs';
import { placeWords, targetProblemLines } from './make-league.messages.mjs';
import { hostedTransferSourceFor } from './transfer-hosted-source.mjs';
import { hostedDatabaseLine, hosted as hostedWords } from './transfer-source-export.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let values;
try {
  ({ values } = parseArgs({
    options: {
      from: { type: 'string' },
      league: { type: 'string' },
      db: { type: 'string' },
      hosted: { type: 'boolean', default: false },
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
let hostedSource;
if (values.hosted) {
  if (values.db !== undefined) {
    console.error(hostedWords.hostedAndFolder);
    process.exit(2);
  }
  const envFile = path.join(root, '.env');
  const chosen = hostedTransferSourceFor({
    env: process.env,
    envFileText: fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : undefined,
    terminal: process.stdin.isTTY === true,
    root,
    trackerProject: trackerProjectFor(import.meta.url),
  });
  if ('problems' in chosen) {
    for (const line of chosen.problems) console.error(line);
    process.exit(2);
  }
  hostedSource = chosen.source;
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

const work = {
  league: values.league,
  data: read.data,
  waiting: read.waiting.map((w) => ({ table: w.table, rows: w.rows })),
};
/** The check's outcome and where it read, or null when it could not (already said). */
async function checked() {
  if (hostedSource === undefined) {
    const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
    const outcome = await checkSourceTotalsInFolder(databaseFolder, work);
    return { outcome, where: words.databaseLine(path.resolve(databaseFolder)) };
  }
  const opened = await openLeagueMakingTarget(hostedSource);
  if (!opened.ok) {
    for (const line of targetProblemLines(opened.problem)) console.error(line);
    return null;
  }
  const { target } = opened;
  try {
    const outcome = await checkSourceTotals({ ...work, on: target });
    return { outcome, where: hostedDatabaseLine(placeWords(target.place)) };
  } catch (error) {
    const code = typeof error === 'object' && error !== null ? error.code : undefined;
    const shown = typeof code === 'string' && /^[A-Z0-9_]{2,24}$/.test(code) ? code : undefined;
    console.error(words.unexpected(shown));
    return null;
  } finally {
    try {
      await target.close();
    } catch {
      // Its error may name the address; the check has already read what it read.
    }
  }
}
const result = await checked();
if (result === null) process.exit(2);
const { outcome, where } = result;
if (!outcome.ok) {
  console.error(words.problems[outcome.problem]);
  process.exit(2);
}
const lines = [...describeSourceTotalsCheck(outcome.check), where];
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
