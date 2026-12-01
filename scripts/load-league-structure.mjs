// `npm run league:structure`: a league's districts and member schools from a file kept
// outside the repository (step 2.271, T-880). A thin script: it reads its options, and
// packages/database does the work (loadLeagueStructureInFolder) through core's commands.
// Without --apply it only says what it would make.
//
// Made-up data only (T-201): it opens a database folder on this computer, never an
// address, and refuses anything that reads as one.
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadLeagueStructureInFolder } from '@srleagues/database';
import * as words from './load-league-structure.messages.mjs';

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

const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
const outcome = await loadLeagueStructureInFolder(databaseFolder, {
  file: path.resolve(values.from),
  league: values.league,
  actorEmail: values.as,
  dryRun: !values.apply,
});
if (!outcome.ok) {
  console.error(words.problems[outcome.problem.kind]);
  if (outcome.problem.kind === 'file-wrong-shape')
    console.error(words.where(outcome.problem.where));
  if (outcome.problem.kind === 'file-names-twice') console.error(words.named(outcome.problem.name));
  process.exit(1);
}
console.log(words.season(outcome.seasonName));
for (const d of outcome.districts) {
  console.log(words.district(d.name, d.there));
  for (const s of outcome.schools.filter((s) => s.district === d.name)) {
    console.log(words.school(s.name, s.there));
  }
}
if (outcome.report === null) {
  console.log(words.dryRunDone);
} else {
  console.log(words.made(outcome.report.madeDistricts, outcome.report.madeSchools));
  if (outcome.report.refused.length > 0) {
    console.log(words.refusedTitle);
    for (const r of outcome.report.refused) console.log(words.refused(r.name, r.code));
  } else {
    console.log(words.allDone);
  }
}
console.log(words.databaseLine(path.resolve(databaseFolder)));
process.exit(outcome.report !== null && outcome.report.refused.length > 0 ? 1 : 0);
