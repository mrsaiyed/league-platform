// The rules of `npm run check:real-database` (step 2.208), kept apart from the database so
// they are tested without one (tests/check-real-database-rules.test.mjs): what the options
// mean, where it connects, how a case's answer is judged and printed, and the exit code.
//
// Where: step 2.202's throw-away PostgreSQL on this computer unless told otherwise, read
// from the file scripts/real-postgres.mjs writes when it starts it. --hosted goes through
// the league-making tool's own guard (sourceFor in make-league-source.mjs, reused, not
// copied): a terminal, both logins given for this one command, each passing the tracker's
// database guard, the certificate checked. Nothing here connects.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { answerGoesAhead, sourceFor } from './make-league-source.mjs';
import * as words from './check-real-database.messages.mjs';

/** The throw-away server's folder and connection file, as scripts/real-postgres.mjs writes them. */
export const localFolder = path.join('.local', 'pg');
export const localConnectionFile = 'connection.json';

/** What the person typed: `{ hosted, help, strict, plantLeakingPool }`, or `{ problems }`. */
export function readOptions(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        hosted: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
        // A known gap (T-642) fails the exit code too.
        strict: { type: 'boolean', default: false },
        // Proving the checks (item 4 of the step): the pool's league setting is set for the
        // whole connection instead of the transaction, so it leaks into the next one.
        'plant-leaking-pool': { type: 'boolean', default: false },
        // Another throw-away server's folder (step 2.210: the restored copy of the restore
        // rehearsal), a folder of its own inside .local, as scripts/real-postgres.mjs takes.
        folder: { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch {
    return { problems: [words.badOption] };
  }
  if (values.hosted && values['plant-leaking-pool']) return { problems: [words.noPlantWhenHosted] };
  if (values.hosted && values.folder !== undefined) return { problems: [words.noFolderWhenHosted] };
  const folder = values.folder === undefined ? localFolder : folderInLocal(values.folder);
  if (folder === undefined) return { problems: [words.folderNotInLocal] };
  return {
    hosted: values.hosted,
    help: values.help,
    strict: values.strict,
    plantLeakingPool: values['plant-leaking-pool'],
    folder,
  };
}

/** `value` as a folder below `.local` (relative, no `..`), or undefined. */
export function folderInLocal(value) {
  if (path.isAbsolute(value) || value.includes('\\')) return undefined;
  const parts = path.posix.normalize(value).split('/');
  if (parts.length < 2 || parts[0] !== '.local' || parts.some((p) => p === '..' || p === ''))
    return undefined;
  return path.join(...parts);
}

const plainLocal = (value) => {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'postgres:' && url.hostname === 'localhost' && url.search === ''
      ? value
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Where to connect: `{ target }` with `{ kind, place, owner, app }` (each login
 * `{ url, ca?, ssl? }`), or `{ problems }`. With `hosted` it is the league-making tool's
 * guard that decides, with exactly that tool's facts.
 */
export function targetFor({
  hosted,
  env,
  envFileText,
  terminal,
  root,
  trackerProject,
  folder = localFolder,
  readText = (file) => readFileSync(file, 'utf8'),
  exists = existsSync,
}) {
  if (hosted) {
    const chosen = sourceFor({
      hosted: true,
      db: undefined,
      env,
      envFileText,
      terminal,
      root,
      trackerProject,
      readText,
    });
    if ('problems' in chosen) return { problems: chosen.problems };
    // The guard checks both addresses as it does for the league-making tool; this script
    // opens only the app's own login on a hosted database (T-643): no owner in the target.
    const { app } = chosen.source;
    return { target: { kind: 'hosted', place: hostOf(app.url), app } };
  }
  const file = path.join(root, folder, localConnectionFile);
  if (!exists(file)) return { problems: [words.noLocalServer] };
  let written;
  try {
    written = JSON.parse(readText(file));
  } catch {
    return { problems: [words.noLocalServer] };
  }
  const ownerUrl = plainLocal(written?.ownerUrl);
  const appUrl = plainLocal(written?.appUrl);
  if (ownerUrl === undefined || appUrl === undefined || typeof written.caFile !== 'string')
    return { problems: [words.localNotPlain] };
  let ca;
  try {
    ca = readText(written.caFile);
  } catch {
    return { problems: [words.noLocalServer] };
  }
  return {
    target: {
      kind: 'local',
      place: words.localPlace,
      owner: { url: ownerUrl, ca },
      app: { url: appUrl, ca },
    },
  };
}

/** The host and port of an address, never its login. */
export function hostOf(url) {
  const parsed = new URL(url);
  return parsed.port === '' ? parsed.hostname : `${parsed.hostname}:${parsed.port}`;
}

/** On a hosted database the person types `check` to go ahead (the tool's own rule). */
export const hostedAnswer = 'check';
export const goesAhead = (answer) => answerGoesAhead(answer, { hosted: true, slug: hostedAnswer });

/** A short error code only (SQLSTATE such as 42501, or ECONNRESET), never a message. */
export function codeOf(error) {
  const code = typeof error === 'object' && error !== null ? error.code : undefined;
  return typeof code === 'string' && /^[A-Z0-9_]{2,24}$/.test(code) ? code : 'no-code';
}

/** The same value whatever the order of an object's keys. */
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}

export const shown = (value) => JSON.stringify(canonical(value));

/** A case's result: it passes when what was seen is exactly what was expected. */
export function judge(name, expected, seen) {
  return { name, pass: shown(expected) === shown(seen), seen: shown(seen) };
}

/** A case that threw: it fails with the error's code only. */
export const thrown = (name, error) => ({ name, pass: false, seen: `error ${codeOf(error)}` });

/** A case not run on a hosted database (T-643); a known gap names its step (T-642). */
export const notRun = (name, gap) => ({
  name,
  pass: false,
  notRun: true,
  seen: '',
  ...(gap === undefined ? {} : { gap: gap.step }),
});

/**
 * A known gap's case judged (T-642): `knownGap` when it saw exactly today's answer, a
 * failure when it saw anything else, and a failure saying the gap closed when it passed.
 */
export function withKnownGap(result, gap) {
  if (gap === undefined) return result;
  if (result.pass) return { ...result, pass: false, gap: gap.step, gapClosed: true };
  if (result.seen === gap.seen) return { ...result, gap: gap.step, knownGap: true };
  return { ...result, gap: gap.step };
}

/** One line per case. */
export function lineFor(result) {
  if (result.notRun === true)
    return result.gap === undefined
      ? `NOT RUN ${result.name}: ${words.notRunHosted}`
      : `NOT RUN ${result.name}: ${words.knownGap(result.gap)}`;
  if (result.pass) return `PASS ${result.name}`;
  if (result.knownGap === true) return `GAP ${result.name}: ${words.knownGap(result.gap)}`;
  if (result.gapClosed === true) return `FAIL ${result.name}: ${words.gapClosed(result.gap)}`;
  const gap = result.gap === undefined ? '' : ` (${words.notTodaysAnswer(result.gap)})`;
  return `FAIL ${result.name}: saw ${result.seen}${gap}`;
}

/**
 * Non-zero on any failure, and when nothing ran at all. A case not run is no failure; a
 * known gap seen as today is none either, unless `strict`.
 */
export function exitCodeFor(results, { strict = false } = {}) {
  const ran = results.filter((result) => result.notRun !== true);
  const fine = (result) => result.pass || (result.knownGap === true && !strict);
  return ran.length > 0 && ran.every(fine) ? 0 : 1;
}

/** What the last line counts: passed, known gaps, not run. */
export const countsOf = (results) => ({
  passed: results.filter((result) => result.pass).length,
  gaps: results.filter((result) => result.knownGap === true).length,
  notRun: results.filter((result) => result.notRun === true).length,
  total: results.length,
});

/** A table name read from the catalog, before it is put in a statement. */
export const plainTableName = (name) =>
  typeof name === 'string' && /^[a-z_][a-z0-9_]{0,62}$/.test(name);
