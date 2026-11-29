// `node scripts/read-source-export.mjs --from <folder or hand_over.json>`: reads Faraj
// League's export and prints what is in it and what is wrong with it (step 2.78). A thin
// script: it only lists and reads files, packages/core does the reading. It writes
// nothing at all unless --report <name> is given, and then only that one file, inside
// the folder it was given.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { describeSourceRead, sourceExportLimits, readSourceExport } from '@srleagues/core';
import * as words from './read-source-export.messages.mjs';

let values;
try {
  ({ values } = parseArgs({
    options: {
      from: { type: 'string' },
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
if (values.from === undefined) {
  console.error(words.missingFrom);
  console.error(words.usage);
  process.exit(2);
}
if (values.report !== undefined && values.report !== path.basename(values.report)) {
  console.error(words.reportName);
  process.exit(2);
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
  const files = {};
  for (const name of fs.readdirSync(from)) {
    if (!/\.(json|csv)$/.test(name) || !fs.statSync(path.join(from, name)).isFile()) continue;
    files[name] = take(path.join(from, name), sourceExportLimits.maxFileBytes);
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

const result = readSourceExport(input);
const lines = describeSourceRead(result);
for (const line of lines) console.log(line);
if (values.report !== undefined) {
  const target = path.join(folder, values.report);
  fs.writeFileSync(target, `${lines.join('\n')}\n`);
  console.log(words.reportWritten(target));
}
process.exit(result.clean ? 0 : 1);
