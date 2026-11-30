// `npm run check:real-database` (step 2.208): the supervised session's database checks
// (step 2.93's line) that need only a database, as a script. One line per case, PASS or
// FAIL with what was seen, and exit code 1 on any failure (2 when it cannot start).
//
// Where: step 2.202's throw-away PostgreSQL on this computer, unless --hosted, which only
// a person at a terminal may give, under the league-making tool's own guard and rules
// (check-real-database-rules.mjs), where it connects only as the app's own login and runs
// only the cases marked hostedSafe, each in a transaction rolled back (T-643). On this
// computer it also commits made-up leagues (as the owner and the app's login) and removes
// them at the end, a last case naming anything left (check-real-database-cases.mjs). It
// names no person, prints each line as its case ends, and never prints an error's message,
// which can repeat an address with its login. Known gaps (T-642) fail only with --strict.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { trackerProjectFor } from '@srleagues/providers';
import { removeOnStop, runCases } from './check-real-database-cases.mjs';
import {
  codeOf,
  countsOf,
  exitCodeFor,
  goesAhead,
  lineFor,
  readOptions,
  targetFor,
} from './check-real-database-rules.mjs';
import * as words from './check-real-database.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function run() {
  const options = readOptions(process.argv.slice(2));
  if ('problems' in options) {
    for (const line of options.problems) console.error(line);
    return 2;
  }
  if (options.help) {
    for (const line of words.usage) console.log(line);
    return 0;
  }
  const envFile = path.join(root, '.env');
  const chosen = targetFor({
    hosted: options.hosted,
    env: process.env,
    envFileText: existsSync(envFile) ? readFileSync(envFile, 'utf8') : undefined,
    terminal: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    root,
    trackerProject: trackerProjectFor(import.meta.url),
    folder: options.folder,
  });
  if ('problems' in chosen) {
    for (const line of chosen.problems) console.error(line);
    return 2;
  }
  const { target } = chosen;
  if (target.kind === 'hosted') {
    for (const line of words.checkBeforeAnswering(target.place)) console.log(line);
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    let answer = '';
    try {
      answer = await terminal.question(words.confirmHosted);
    } catch {
      answer = '';
    } finally {
      terminal.close();
    }
    if (!goesAhead(answer)) {
      console.log(words.notConfirmed);
      return 2;
    }
  }
  console.log(words.checking(target.place));
  if (options.plantLeakingPool) console.log(words.plantedLeak);
  // Ctrl-C or SIGTERM removes what this run committed before it ends (T-644).
  const word = randomBytes(4).toString('hex');
  removeOnStop({ target, word });
  let results;
  try {
    results = await runCases({
      target,
      word,
      plant: { leakingPool: options.plantLeakingPool },
      onResult: (result) => console.log(lineFor(result)),
      onNote: (line) => console.log(line),
    });
  } catch (error) {
    console.error(words.cannotConnect(codeOf(error)));
    return 2;
  }
  console.log(words.summary(countsOf(results)));
  return exitCodeFor(results, { strict: options.strict });
}

process.exitCode = await run();
