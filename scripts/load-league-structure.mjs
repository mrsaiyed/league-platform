// `npm run league:structure`: a league's districts and member schools from a file kept
// outside the repository (step 2.271, T-880). A thin script: it reads its options, and
// packages/database does the work (loadLeagueStructureInFolder) through core's commands.
// Without --apply it only says what it would make.
//
// Where: a database folder on this computer (--db, or .local/seed-db; never an address),
// or with --hosted the hosted database the website reads (step 2.271 part 2, T-883),
// decided and opened by hosted-terminal-run.mjs exactly as transfer:source --hosted.
// Made-up data only until the founder's own run (T-201).
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadLeagueStructure, loadLeagueStructureInFolder } from '@srleagues/database';
import { hostedSourceOrExit, runOnHosted } from './hosted-terminal-run.mjs';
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
      hosted: { type: 'boolean', default: false },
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

// Where, before the file is read: a hosted database's settings are checked first.
const hostedSource = values.hosted
  ? hostedSourceOrExit({
      values,
      root,
      scriptUrl: import.meta.url,
      folders: [['--from', values.from]],
    })
  : undefined;
const work = {
  file: path.resolve(values.from),
  league: values.league,
  actorEmail: values.as,
};

/** Why it could not start, printed; false. */
function said(outcome) {
  if (outcome.ok) return true;
  console.error(words.problems[outcome.problem.kind]);
  if (outcome.problem.kind === 'file-wrong-shape')
    console.error(words.where(outcome.problem.where));
  if (outcome.problem.kind === 'file-names-twice') console.error(words.named(outcome.problem.name));
  return false;
}

/** The season, then each district and its schools. */
function plan(outcome, indent = '') {
  console.log(`${indent}${words.season(outcome.seasonName)}`);
  for (const d of outcome.districts) {
    console.log(`${indent}${words.district(d.name, d.there)}`);
    for (const s of outcome.schools.filter((s) => s.district === d.name)) {
      console.log(`${indent}${words.school(s.name, s.there)}`);
    }
  }
}

/** The report, then the exit code: 1 when anything was refused. */
function report(outcome, whereLine) {
  if (!said(outcome)) return 1;
  plan(outcome);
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
  console.log(whereLine);
  return outcome.report !== null && outcome.report.refused.length > 0 ? 1 : 0;
}

if (hostedSource !== undefined) {
  process.exit(
    await runOnHosted({
      source: hostedSource,
      slug: values.league,
      changing: values.apply,
      planHeading: words.hostedPlanHeading,
      showPlan: async (on) => {
        const dry = await loadLeagueStructure({ ...work, dryRun: true, on });
        if (!said(dry)) return false;
        plan(dry, '  ');
        return true;
      },
      carryOut: async (on, whereLine) =>
        report(await loadLeagueStructure({ ...work, dryRun: !values.apply, on }), whereLine),
    }),
  );
}
const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
const outcome = await loadLeagueStructureInFolder(databaseFolder, {
  ...work,
  dryRun: !values.apply,
});
process.exit(report(outcome, words.databaseLine(path.resolve(databaseFolder))));
