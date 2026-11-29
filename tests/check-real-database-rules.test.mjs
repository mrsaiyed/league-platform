// The rules of `npm run check:real-database` (step 2.208), without a database: the
// options, where it connects (the league-making tool's guard for --hosted), how a case
// is judged and printed, and the exit code.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  codeOf,
  countsOf,
  exitCodeFor,
  goesAhead,
  judge,
  lineFor,
  notRun,
  plainTableName,
  readOptions,
  targetFor,
  thrown,
  withKnownGap,
} from '../scripts/check-real-database-rules.mjs';
import { caseMarks } from '../scripts/check-real-database-cases.mjs';
import { knownGaps } from '../scripts/check-real-database-gaps.mjs';
import * as words from '../scripts/check-real-database.messages.mjs';

const root = path.join(path.sep, 'repo');
const connectionFile = path.join(root, '.local', 'pg', 'connection.json');
const written = {
  ownerUrl: 'postgres://owner:made-up@localhost:54329/postgres',
  appUrl: 'postgres://app_login:made-up@localhost:54329/postgres',
  caFile: '/made-up/ca.pem',
};
const files = (contents) => ({
  exists: (file) => file in contents,
  readText: (file) => {
    if (!(file in contents)) throw new Error('missing');
    return contents[file];
  },
});
const local = (contents) => targetFor({ hosted: false, env: {}, root, ...files(contents) });

describe('the options', () => {
  it('takes --hosted, --help, --strict and the planted leak, and nothing else', () => {
    assert.deepEqual(readOptions([]), {
      hosted: false,
      help: false,
      strict: false,
      plantLeakingPool: false,
      folder: path.join('.local', 'pg'),
    });
    assert.deepEqual(readOptions(['--hosted']), {
      hosted: true,
      help: false,
      strict: false,
      plantLeakingPool: false,
      folder: path.join('.local', 'pg'),
    });
    assert.equal(readOptions(['--strict']).strict, true);
    assert.deepEqual(readOptions(['--plant-leaking-pool']).plantLeakingPool, true);
    assert.deepEqual(readOptions(['--db', 'x']), { problems: [words.badOption] });
    assert.deepEqual(readOptions(['extra']), { problems: [words.badOption] });
  });

  it('takes another throw-away server’s folder inside .local only, never with --hosted', () => {
    assert.equal(
      readOptions(['--folder', '.local/pg-restore-to']).folder,
      path.join('.local', 'pg-restore-to'),
    );
    for (const folder of ['.local', '/tmp/pg', '../.local/pg', '.local/../pg', 'pg', '.local\\pg'])
      assert.deepEqual(readOptions(['--folder', folder]), { problems: [words.folderNotInLocal] });
    assert.deepEqual(readOptions(['--hosted', '--folder', '.local/pg']), {
      problems: [words.noFolderWhenHosted],
    });
    const other = path.join(root, '.local', 'pg-restore-to', 'connection.json');
    const chosen = targetFor({
      hosted: false,
      env: {},
      root,
      folder: path.join('.local', 'pg-restore-to'),
      ...files({ [other]: JSON.stringify(written), [written.caFile]: 'MADE-UP CERTIFICATE' }),
    });
    assert.equal(chosen.target.owner.url, written.ownerUrl);
    assert.deepEqual(local({ [other]: JSON.stringify(written) }), {
      problems: [words.noLocalServer],
    });
  });

  it('never plants a fault on a hosted database', () => {
    assert.deepEqual(readOptions(['--hosted', '--plant-leaking-pool']), {
      problems: [words.noPlantWhenHosted],
    });
  });
});

describe('where it connects', () => {
  it('by default, the throw-away PostgreSQL its start wrote down', () => {
    const chosen = local({
      [connectionFile]: JSON.stringify(written),
      [written.caFile]: 'MADE-UP CERTIFICATE',
    });
    assert.deepEqual(chosen, {
      target: {
        kind: 'local',
        place: words.localPlace,
        owner: { url: written.ownerUrl, ca: 'MADE-UP CERTIFICATE' },
        app: { url: written.appUrl, ca: 'MADE-UP CERTIFICATE' },
      },
    });
  });

  it('refuses when none runs, and an address not plainly on this computer', () => {
    assert.deepEqual(local({}), { problems: [words.noLocalServer] });
    for (const appUrl of [
      'postgres://app_login@db.example.com:5432/postgres',
      'postgres://app_login@localhost:54329/postgres?sslmode=disable',
      'not an address',
    ]) {
      const chosen = local({
        [connectionFile]: JSON.stringify({ ...written, appUrl }),
        [written.caFile]: 'MADE-UP CERTIFICATE',
      });
      assert.deepEqual(chosen, { problems: [words.localNotPlain] });
    }
  });

  it('with --hosted, asks the league-making tool’s guard, which refuses without a terminal', () => {
    const chosen = targetFor({
      hosted: true,
      env: {
        MIGRATION_DATABASE_URL: written.ownerUrl,
        PLATFORM_DATABASE_URL: written.appUrl,
      },
      envFileText: undefined,
      terminal: false,
      root,
      trackerProject: undefined,
    });
    assert.equal('problems' in chosen, true);
    assert.equal(chosen.problems.length, 1);
    assert.match(chosen.problems[0], /terminal/);
  });

  it('with --hosted at a terminal, both logins pass the guard, never a .env’s; only the app’s is kept (T-643)', () => {
    const env = {
      MIGRATION_DATABASE_URL: written.ownerUrl,
      PLATFORM_DATABASE_URL: written.appUrl,
    };
    const facts = { hosted: true, root, terminal: true, trackerProject: undefined };
    const fromEnvFile = targetFor({
      ...facts,
      env,
      envFileText: `PLATFORM_DATABASE_URL=${written.appUrl}\n`,
    });
    assert.equal('problems' in fromEnvFile, true);
    const given = targetFor({ ...facts, env, envFileText: undefined });
    assert.equal('target' in given, true, JSON.stringify(given));
    assert.equal(given.target.kind, 'hosted');
    assert.equal(given.target.place, 'localhost:54329');
    assert.equal('owner' in given.target, false);
    assert.equal(given.target.app.url, written.appUrl);
    assert.match(words.checkBeforeAnswering('x').join(' '), /as the app’s own login only/);
  });

  it('goes ahead on a hosted database only when the person types check', () => {
    assert.equal(goesAhead('check'), true);
    assert.equal(goesAhead('  check '), true);
    for (const answer of ['yes', 'y', 'Check', '']) assert.equal(goesAhead(answer), false);
  });
});

describe('judging and printing', () => {
  it('passes only on exactly the expected answer, whatever the order of its keys', () => {
    assert.equal(judge('a', { x: 1, y: [2] }, { y: [2], x: 1 }).pass, true);
    assert.equal(judge('a', { x: 1 }, { x: 1, y: 0 }).pass, false);
    assert.equal(judge('a', [], ['teams: 1']).pass, false);
    assert.equal(judge('a', '42501', 'allowed').pass, false);
  });

  it('prints one line per case, with what was seen when it fails', () => {
    assert.equal(lineFor(judge('fence-holds-on-teams', 0, 0)), 'PASS fence-holds-on-teams');
    assert.equal(
      lineFor(judge('fence-holds-on-teams', { rows: 0 }, { rows: 3 })),
      'FAIL fence-holds-on-teams: saw {"rows":3}',
    );
  });

  it('a case that threw shows its code, never its message', () => {
    const error = Object.assign(
      new Error('password authentication failed for user someone at a made-up host'),
      {
        code: '28P01',
      },
    );
    assert.equal(lineFor(thrown('a', error)), 'FAIL a: saw error 28P01');
    assert.equal(codeOf(new Error('no code here')), 'no-code');
    assert.equal(codeOf({ code: 'has spaces and a secret' }), 'no-code');
  });

  it('exits non-zero on any failure, and when nothing ran', () => {
    assert.equal(exitCodeFor([judge('a', 1, 1), judge('b', 1, 1)]), 0);
    assert.equal(exitCodeFor([judge('a', 1, 1), judge('b', 1, 2)]), 1);
    assert.equal(exitCodeFor([]), 1);
    // A case not run on a hosted database is no failure, but something must have run.
    assert.equal(exitCodeFor([judge('a', 1, 1), notRun('b')]), 0);
    assert.equal(exitCodeFor([notRun('b')]), 1);
    assert.match(lineFor(notRun('b')), /^NOT RUN b: /);
    assert.equal(
      lineFor(notRun('b', { name: 'b', step: '2.230', seen: '1' })),
      'NOT RUN b: closed by step 2.230',
    );
  });

  it('judges a known gap by its exact answer of today (T-642)', () => {
    const gap = { name: 'a', step: '2.230', seen: '2' };
    const today = withKnownGap(judge('a', 1, 2), gap);
    assert.equal(lineFor(today), 'GAP a: closed by step 2.230');
    assert.equal(exitCodeFor([today]), 0);
    assert.equal(exitCodeFor([today], { strict: true }), 1);
    // Another answer, a timeout's code, or a pass: each a failure.
    const other = withKnownGap(judge('a', 1, 3), gap);
    assert.equal(
      lineFor(other),
      'FAIL a: saw 3 (a known gap of step 2.230, but not the answer it gives today)',
    );
    assert.equal(exitCodeFor([other]), 1);
    const late = withKnownGap(thrown('a', { code: 'MEETING_TIMEOUT' }), gap);
    assert.equal(exitCodeFor([late]), 1);
    const closed = withKnownGap(judge('a', 1, 1), gap);
    assert.match(lineFor(closed), /^FAIL a: gap closed: take it off the list/);
    assert.equal(exitCodeFor([closed]), 1);
    assert.equal(withKnownGap(judge('b', 1, 2), undefined).knownGap, undefined);
    assert.deepEqual(countsOf([judge('a', 1, 1), notRun('b'), judge('c', 1, 2), today]), {
      passed: 1,
      gaps: 1,
      notRun: 1,
      total: 4,
    });
  });

  it('lists each known gap once, with its step and today’s answer as JSON', () => {
    const names = knownGaps.map((gap) => gap.name);
    assert.equal(new Set(names).size, names.length);
    for (const gap of knownGaps) {
      assert.match(gap.step, /^2\.\d+$/);
      assert.doesNotThrow(() => JSON.parse(gap.seen));
    }
  });

  it('marks no case that commits or uses the tables’ owner as safe on a hosted database (T-643)', () => {
    const marks = caseMarks(['leagues', 'teams']);
    const wrong = marks.filter((one) => one.hostedSafe && (one.usesOwner || one.commits));
    assert.deepEqual(wrong, []);
    assert.equal(marks.filter((one) => one.hostedSafe).length > 0, true);
    for (const gap of knownGaps)
      assert.equal(marks.find((one) => one.name === gap.name)?.hostedSafe, false, gap.name);
    for (const name of [
      'fence-holds-on-teams',
      'everything-this-run-committed-is-removed-at-the-end',
    ])
      assert.equal(marks.find((one) => one.name === name)?.hostedSafe, false, name);
  });

  it('puts only a plain table name into a statement', () => {
    assert.equal(plainTableName('site_releases'), true);
    for (const name of ['teams; drop', 'Teams', '"x"', '', 'a'.repeat(64)])
      assert.equal(plainTableName(name), false);
  });
});
