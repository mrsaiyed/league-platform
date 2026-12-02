// `npm run transfer:source`: brings the source league's export (read by readSourceExport,
// step 2.78) into one unpublished league of a local test database, through the product's
// own commands (step 2.79). A thin script: it reads its options and the export's files,
// packages/database carries out the transfer, packages/core plans it and words the report.
// A dry run by default; --apply makes it, and a second --apply changes nothing (T-604).
//
// Where: a database folder on this computer (--db, or .local/seed-db), or with --hosted a
// hosted database (step 2.258): its two logins only from this terminal's settings, checked
// by transfer-hosted-source.mjs before anything connects, opened by league:make's own
// opener; before --apply it shows where, the dry run's plan and the league as that database
// holds it, then asks for the league's short name, typed (T-724). The
// same transfer runs in both. It never prints an error's message (it can repeat an
// address with its login). Made-up data only until the founder's own run (T-201).
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  describeSourceRead,
  describeSourceTransfer,
  forfeitNumbersChoices,
  readSourceExport,
  sourceExportLimits,
} from '@srleagues/core';
import {
  openLeagueMakingTarget,
  transferSourceExport,
  transferSourceExportInFolder,
} from '@srleagues/database';
import { trackerProjectFor } from '@srleagues/providers';
import { answerGoesAhead } from './make-league-source.mjs';
import { checkBeforeAnswering, placeWords, targetProblemLines } from './make-league.messages.mjs';
import { hostedTransferSourceFor } from './transfer-hosted-source.mjs';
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
      hosted: { type: 'boolean', default: false },
      apply: { type: 'boolean', default: false },
      'forfeit-numbers': { type: 'string' },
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
const forfeitNumbersGiven = values['forfeit-numbers'] !== undefined;
const forfeitNumbers = values['forfeit-numbers'] ?? 'as-old-site';
if (!forfeitNumbersChoices.includes(forfeitNumbers)) {
  console.error(words.forfeitNumbersChoice);
  console.error(words.usage);
  process.exit(2);
}
// Where, before anything is read: a hosted database's settings are checked first.
let hostedSource;
if (values.hosted) {
  if (values.db !== undefined) {
    console.error(words.hosted.hostedAndFolder);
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

const work = {
  league: values.league,
  actorEmail: values.as,
  data: read.data,
  // What is not brought (step 2.288): the media rows and the reader's count of every table,
  // kept in the transfer's record by a run that writes; the report ends with them.
  leftBehind: {
    media: read.media,
    tables: read.tables,
    seasons: read.data.seasons.map((s) => ({ id: s.id, label: s.label })),
  },
  exportName: input.form === 'single' ? input.name : path.basename(from),
  dryRun: !values.apply,
  forfeitNumbers,
};

/** The report, then the exit code: 1 when anything was refused. */
function report(outcome, where) {
  if (!outcome.ok) {
    console.error(words.problems[outcome.problem]);
    for (const game of outcome.games ?? []) console.error(words.otherWayGame(game));
    return 1;
  }
  console.log('');
  console.log(where);
  for (const line of describeSourceTransfer(
    outcome.plan,
    outcome.done,
    !values.apply,
    work.leftBehind,
  )) {
    console.log(line);
  }
  return outcome.done.refused.length === 0 ? 0 : 1;
}

/** A short error code only (SQLSTATE such as 23505, or ECONNRESET), never a message. */
function codeOf(error) {
  const code = typeof error === 'object' && error !== null ? error.code : undefined;
  return typeof code === 'string' && /^[A-Z0-9_]{2,24}$/.test(code) ? code : undefined;
}

const stoppedAtQuestion = new Error('stopped at the question');
/** One line typed (or, for the tests' own server only, piped); null when input ends first. */
async function askLine(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  prompt.on('SIGINT', () => controller.abort());
  const ended = new Promise((resolve) => prompt.once('close', () => resolve(null)));
  try {
    return await Promise.race([prompt.question(question, { signal: controller.signal }), ended]);
  } catch (error) {
    if (controller.signal.aborted) throw stoppedAtQuestion;
    throw error;
  } finally {
    prompt.close();
  }
}

async function runHosted() {
  const opened = await openLeagueMakingTarget(hostedSource);
  if (!opened.ok) {
    for (const line of targetProblemLines(opened.problem)) console.error(line);
    return 1;
  }
  const { target } = opened;
  try {
    console.log('');
    console.log(words.hosted.leagueLine(values.league));
    console.log(words.hostedDatabaseLine(placeWords(target.place)));
    if (values.apply) {
      // First the dry run's plan and the league as that database holds it, then the question
      // (T-724, amended): the answer is given knowing what it will do, and to which league.
      const dry = await transferSourceExport({ ...work, dryRun: true, on: target });
      if (!dry.ok) {
        console.error(words.problems[dry.problem]);
        for (const game of dry.games ?? []) console.error(words.otherWayGame(game));
        return 1;
      }
      console.log('');
      console.log(words.hosted.planHeading);
      for (const line of describeSourceTransfer(dry.plan, dry.done, true)) {
        if (/^(Would make|Already there|Would skip)/.test(line)) console.log(`  ${line}`);
      }
      console.log(words.hosted.leagueInDatabase(dry.league.name, values.league, dry.league.status));
      console.log('');
      for (const line of checkBeforeAnswering(target.place)) console.log(line);
      const answer = await askLine(words.hosted.confirmApply);
      if (answer === null) {
        console.log(words.hosted.noAnswer);
        return 1;
      }
      if (!answerGoesAhead(answer, { hosted: true, slug: values.league })) {
        console.log(words.hosted.notApplied);
        return 1;
      }
    }
    const outcome = await transferSourceExport({ ...work, on: target });
    return report(outcome, words.hostedDatabaseLine(placeWords(target.place)));
  } catch (error) {
    if (error === stoppedAtQuestion) {
      console.log('');
      console.log(words.hosted.stopped);
      return 130;
    }
    console.error(words.hosted.unexpected(codeOf(error)));
    return 1;
  } finally {
    try {
      await target.close();
    } catch {
      // Closing cannot change what was made, and its error may name the address.
    }
  }
}

// The question (step 2.287, S-300): asked only before --apply, at a terminal, when the
// export has a game the old site scored and then ruled a forfeit and no --forfeit-numbers
// was given. Enter keeps the old site's way; a run with no terminal takes the default.
const ruledScored = read.data.games.filter(
  (g) => g.final && g.forfeitTeamId !== null && g.score !== null,
);
if (
  !forfeitNumbersGiven &&
  values.apply &&
  process.stdin.isTTY === true &&
  ruledScored.length > 0
) {
  const teamName = new Map(read.data.teams.map((t) => [t.id, t.name]));
  console.log('');
  console.log(words.forfeitQuestionHeading);
  for (const g of ruledScored) {
    console.log(
      words.forfeitQuestionGame(
        teamName.get(g.homeTeamId) ?? '',
        teamName.get(g.awayTeamId) ?? '',
        g.score.home,
        g.score.away,
      ),
    );
  }
  let answer;
  try {
    answer = await askLine(words.forfeitQuestion);
  } catch (error) {
    if (error !== stoppedAtQuestion) throw error;
    answer = null;
  }
  const choice = answer === null ? undefined : words.forfeitAnswer(answer);
  if (choice === undefined) {
    console.log(answer === null ? words.forfeitNoAnswer : words.forfeitNotUnderstood);
    process.exit(answer === null ? 130 : 2);
  }
  work.forfeitNumbers = choice;
}

if (hostedSource !== undefined) process.exit(await runHosted());
const databaseFolder = values.db ?? path.join(root, '.local', 'seed-db');
const outcome = await transferSourceExportInFolder(databaseFolder, work);
process.exit(report(outcome, words.databaseLine(path.resolve(databaseFolder))));
