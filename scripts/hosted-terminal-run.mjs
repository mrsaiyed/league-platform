// `--hosted` for league:structure and transfer:tracker (step 2.271 part 2, T-883): the same
// way as transfer:source --hosted (step 2.258), so the founder's demo sitting runs on the
// hosted database the website reads. A thin layer: the place is decided before anything is
// read or connects (transfer-hosted-source.mjs: league:make's two logins from this
// terminal only, the tracker's own Supabase project refused by its reference, TLS with the
// certificate checked, never in CI, a terminal, the tests' own switch); opened by
// league:make's own opener; before a change it shows where, the dry run's plan and the
// league as that database holds it, then asks for the league's short name, typed (T-724).
// It never prints an error's message (it can repeat an address with its login).
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { leagueNamedByShortName, openLeagueMakingTarget } from '@srleagues/database';
import { trackerProjectFor } from '@srleagues/providers';
import { answerGoesAhead } from './make-league-source.mjs';
import { checkBeforeAnswering, placeWords, targetProblemLines } from './make-league.messages.mjs';
import { hostedTransferSourceFor } from './transfer-hosted-source.mjs';
import { hostedDatabaseLine, hosted as words } from './transfer-source-export.messages.mjs';

/**
 * The hosted source, decided from this terminal's settings; or the refusal's lines printed
 * and the program ended (exit 2). Call it before reading any file or opening anything.
 */
export function hostedSourceOrExit({ values, root, scriptUrl, folders = [] }) {
  if (values.db !== undefined) {
    console.error(words.hostedAndFolder);
    process.exit(2);
  }
  // Nothing real goes into the project's folder, where AI sessions work (review M2): a file
  // or folder a hosted run reads or writes is refused there, before anything is read.
  for (const [option, value] of folders) {
    if (value !== undefined && insideFolder(root, value)) {
      console.error(words.insideProject(option));
      process.exit(2);
    }
  }
  const envFile = path.join(root, '.env');
  const chosen = hostedTransferSourceFor({
    env: process.env,
    envFileText: fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : undefined,
    terminal: process.stdin.isTTY === true,
    root,
    trackerProject: trackerProjectFor(scriptUrl),
  });
  if ('problems' in chosen) {
    for (const line of chosen.problems) console.error(line);
    process.exit(2);
  }
  return chosen.source;
}

/** Whether `place` (a path as typed) is the folder `root` or anywhere inside it. */
export function insideFolder(root, place) {
  const fold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const relative = path.relative(fold(path.resolve(root)), fold(path.resolve(place)));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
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

/**
 * Opens the hosted database and runs the work there; the exit code. `showPlan(target)`
 * prints the dry run's plan (true) or why it cannot go on (false); it runs only when
 * `changing`, before the question. `carryOut(target, whereLine)` does the work and returns
 * the exit code.
 */
export async function runOnHosted({ source, slug, changing, planHeading, showPlan, carryOut }) {
  const opened = await openLeagueMakingTarget(source);
  if (!opened.ok) {
    for (const line of targetProblemLines(opened.problem)) console.error(line);
    return 1;
  }
  const { target } = opened;
  const whereLine = hostedDatabaseLine(placeWords(target.place));
  try {
    console.log('');
    console.log(words.leagueLine(slug));
    console.log(whereLine);
    if (changing) {
      console.log('');
      console.log(planHeading);
      if (!(await showPlan(target))) return 1;
      const league = await leagueNamedByShortName(target.login, slug);
      if (league !== undefined) {
        console.log(words.leagueInDatabase(league.name, slug, league.status));
      }
      console.log('');
      for (const line of checkBeforeAnswering(target.place)) console.log(line);
      const answer = await askLine(words.confirmApply);
      if (answer === null) {
        console.log(words.noAnswer);
        return 1;
      }
      if (!answerGoesAhead(answer, { hosted: true, slug })) {
        console.log(words.notApplied);
        return 1;
      }
    }
    return await carryOut(target, whereLine);
  } catch (error) {
    if (error === stoppedAtQuestion) {
      console.log('');
      console.log(words.stopped);
      return 130;
    }
    console.error(words.unexpected(codeOf(error)));
    return 1;
  } finally {
    try {
      await target.close();
    } catch {
      // Closing cannot change what was made, and its error may name the address.
    }
  }
}
