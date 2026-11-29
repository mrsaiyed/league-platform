// `node scripts/restore-league.mjs`: puts back a league its owner deleted (step 2.133,
// O-10), for our staff, within 30 days of the deletion. Built as scripts/remove-league.mjs
// is: the same guard decides where (make-league-source.mjs: this computer unless told,
// --hosted only at a terminal), the same logins open the target. Without --apply it
// shows the league and when it was deleted and changes nothing; with --apply,
// packages/database restores it through the product's own command (core's
// restoreDeletedLeague, through removalTransaction), which also queues the league's
// unfinished work again (T-626). It never prints an error's message, only a code.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { openLeagueMakingTarget, previewLeagueRestore, restoreLeague } from '@srleagues/database';
import { trackerProjectFor } from '@srleagues/providers';
import { sourceFor } from './make-league-source.mjs';
import * as words from './restore-league.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let values;
try {
  ({ values } = parseArgs({
    options: {
      'short-name': { type: 'string' },
      as: { type: 'string' },
      apply: { type: 'boolean', default: false },
      db: { type: 'string' },
      hosted: { type: 'boolean', default: false },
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

async function run(stage) {
  const slug = values['short-name']?.trim() ?? '';
  const staffEmail = values.as?.trim() ?? '';
  const missing = [slug === '' ? 'short-name' : null, staffEmail === '' ? 'as' : null];
  if (missing.some((name) => name !== null)) {
    for (const name of missing) if (name !== null) console.error(words.missingOption(name));
    return 2;
  }
  const envFile = path.join(root, '.env');
  const chosen = sourceFor({
    hosted: values.hosted,
    db: values.db,
    env: process.env,
    envFileText: existsSync(envFile) ? readFileSync(envFile, 'utf8') : undefined,
    terminal: process.stdin.isTTY === true,
    root,
    trackerProject: trackerProjectFor(import.meta.url),
  });
  if ('problems' in chosen) {
    for (const line of chosen.problems) console.error(line);
    return 2;
  }
  if (chosen.note !== undefined) console.log(chosen.note);

  const opened = await openLeagueMakingTarget(chosen.source);
  if (!opened.ok) {
    for (const line of words.targetProblemLines(opened.problem)) console.error(line);
    return 1;
  }
  const { target } = opened;
  stage.close = () => target.close();
  const request = { slug, staffEmail };

  const preview = await previewLeagueRestore(target, request);
  if (!preview.ready) {
    for (const line of words.readinessLines(preview.problem)) console.error(line);
    return 1;
  }
  const { league } = preview;
  if (league === undefined) {
    console.error(words.notFound(slug));
    return 1;
  }
  if (league.deletedAt === null) {
    console.error(words.notDeleted(league));
    return 1;
  }
  if (league.tooLate) {
    console.error(words.tooLate(league));
    return 1;
  }
  if (preview.staffAccountId === undefined) {
    console.error(words.staffUnknown(staffEmail));
    return 1;
  }
  if (!values.apply) {
    for (const line of words.previewLines(league)) console.log(line);
    return 0;
  }
  const outcome = await restoreLeague(target, request);
  if (outcome.ok) {
    for (const line of words.restoredLines(outcome.restored)) console.log(line);
    return 0;
  }
  const { problem } = outcome;
  if (problem.kind === 'not-found') console.error(words.notFound(slug));
  else if (problem.kind === 'staff-unknown') console.error(words.staffUnknown(staffEmail));
  else if (problem.kind === 'not-deleted') console.error(words.notDeleted(league));
  else if (problem.kind === 'too-late') console.error(words.tooLate(league));
  else if (problem.kind === 'failed') console.error(words.failed(problem.reason));
  else for (const line of words.readinessLines(problem)) console.error(line);
  return 1;
}

const stage = { close: async () => {} };
let exitCode = 1;
try {
  exitCode = await run(stage);
} catch (error) {
  const code = typeof error === 'object' && error !== null ? error.code : undefined;
  console.error(
    words.failed(typeof code === 'string' && /^[A-Z0-9_]{2,24}$/.test(code) ? code : undefined),
  );
  exitCode = 1;
} finally {
  try {
    await stage.close();
  } catch {
    // Closing cannot change what was restored, and its error may name the address.
  }
}
process.exit(exitCode);
