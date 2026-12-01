// `npm run transfer:tracker`: brings the games the old live tracker recorded into one
// league and season of a local test database (step 2.58, F-7). A thin script: it reads
// its options, and packages/database does the work (transferTrackerGamesInFolder), with
// the plan and the comparing in packages/core. Without --run it only shows the plan.
//
// Where: a database folder on this computer (--db, or .local/seed-db; never an address),
// or with --hosted the hosted database the website reads (step 2.271 part 2, T-883),
// decided and opened by hosted-terminal-run.mjs exactly as transfer:source --hosted.
// Made-up data only until the founder's own run (T-201). The backup is read from a copy.
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { describeTransferPlan, describeTransferReport } from '@srleagues/core';
import {
  TrackerBackupError,
  transferTrackerGames,
  transferTrackerGamesInFolder,
} from '@srleagues/database';
import { hostedSourceOrExit, runOnHosted } from './hosted-terminal-run.mjs';
import * as words from './transfer-tracker-games.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let values;
try {
  ({ values } = parseArgs({
    options: {
      backup: { type: 'string' },
      league: { type: 'string' },
      season: { type: 'string' },
      as: { type: 'string' },
      db: { type: 'string' },
      hosted: { type: 'boolean', default: false },
      work: { type: 'string' },
      'with-opponents': { type: 'boolean', default: false },
      run: { type: 'boolean', default: false },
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
for (const name of ['backup', 'league', 'season', 'as']) {
  if (values[name] === undefined) {
    console.error(words.missingOption(name));
    console.error(words.usage);
    process.exit(2);
  }
}

// Where, before the backup is read: a hosted database's settings are checked first.
const hostedSource = values.hosted
  ? hostedSourceOrExit({
      values,
      root,
      scriptUrl: import.meta.url,
      folders: [
        ['--backup', values.backup],
        ['--work', values.work],
      ],
    })
  : undefined;
// With --hosted the backup's working copy goes in the system's temporary folder, never in
// this project's folder (review M2); a made-up local run keeps .local/transfer-work.
const defaultWork = values.hosted ? os.tmpdir() : path.join(root, '.local', 'transfer-work');
const work = {
  backupFolder: values.backup,
  workDir: path.resolve(values.work ?? defaultWork),
  league: values.league,
  season: values.season,
  actorEmail: values.as,
  withOpponents: values['with-opponents'],
  onWorkLeftBehind: (folder) => console.error(words.workLeftBehind(folder)),
};

/** The outcome, or null with why printed (a backup it cannot read, or what is not found). */
async function attempt(transfer) {
  let outcome;
  try {
    outcome = await transfer();
  } catch (error) {
    if (error instanceof TrackerBackupError) {
      console.error(words.backupProblems[error.problem] ?? error.message);
      return null;
    }
    throw error;
  }
  if (!outcome.ok) {
    console.error(words.setupProblems[outcome.problem.kind]);
    return null;
  }
  return outcome;
}

const toldOf = (outcome) => ({
  data: outcome.backup,
  timeZone: outcome.timeZone,
  withOpponents: values['with-opponents'],
});

/** The plan and the report, then the exit code. */
function report(outcome, whereLine) {
  if (outcome === null) return 1;
  const said = toldOf(outcome);
  for (const line of describeTransferPlan(said, outcome.plan)) console.log(line);
  if (outcome.report === null) {
    console.log(words.dryRunDone);
  } else {
    console.log('');
    for (const line of describeTransferReport(said, outcome.report)) console.log(line);
  }
  console.log(whereLine);
  // Not done unless nothing was blocked, the run went through, and every one of the tracked
  // team's players was brought over (the plan and the report warn about any left out).
  const complete =
    outcome.report?.stopped == null &&
    outcome.plan.ready &&
    outcome.plan.notBroughtOver.length === 0;
  return complete ? 0 : 1;
}

if (hostedSource !== undefined) {
  process.exit(
    await runOnHosted({
      source: hostedSource,
      slug: values.league,
      changing: values.run,
      planHeading: words.hostedPlanHeading,
      showPlan: async (on) => {
        const dry = await attempt(() => transferTrackerGames({ ...work, dryRun: true, on }));
        if (dry === null) return false;
        for (const line of describeTransferPlan(toldOf(dry), dry.plan)) console.log(`  ${line}`);
        return true;
      },
      carryOut: async (on, whereLine) =>
        report(
          await attempt(() => transferTrackerGames({ ...work, dryRun: !values.run, on })),
          whereLine,
        ),
    }),
  );
}
const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
const outcome = await attempt(() =>
  transferTrackerGamesInFolder(databaseFolder, { ...work, dryRun: !values.run }),
);
process.exit(report(outcome, words.databaseLine(path.resolve(databaseFolder))));
