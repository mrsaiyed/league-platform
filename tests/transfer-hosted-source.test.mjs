// Step 2.258: where the source transfer and its totals check may go with --hosted
// (scripts/transfer-hosted-source.mjs), decided before anything connects: each refusal by
// name, the tracker's own project planted in made-up addresses in several spellings. No
// server: nothing here connects. The runs on a real server are in
// tests/real-postgres/transfer-hosted.test.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { insideFolder } from '../scripts/hosted-terminal-run.mjs';
import { hostedTransferSourceFor, testSwitch } from '../scripts/transfer-hosted-source.mjs';
import * as totalsWords from '../scripts/check-source-totals.messages.mjs';
import { usage as structureUsage } from '../scripts/load-league-structure.messages.mjs';
import { usage as trackerUsage } from '../scripts/transfer-tracker-games.messages.mjs';
import {
  forfeitAnswer,
  hostedDatabaseLine,
  hosted as words,
  usage,
} from '../scripts/transfer-source-export.messages.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// The tracker's project reference, read where the guard reads it (it is public, never written here).
const siteFile = new URL('../supabase/site.json', import.meta.url);
const tracker = new URL(JSON.parse(fs.readFileSync(siteFile, 'utf8')).url).hostname.split('.')[0];

const local = (user) => `postgres://${user}:made-up-pw@localhost:54329/postgres`;
const good = {
  MIGRATION_DATABASE_URL: local('owner'),
  PLATFORM_DATABASE_URL: local('app_login'),
  MIGRATION_DATABASE_CA: '/made-up/ca.pem',
};
const decide = (env, more = {}) =>
  hostedTransferSourceFor({
    env,
    envFileText: undefined,
    terminal: true,
    root,
    trackerProject: tracker,
    readText: () => 'made-up certificate',
    ...more,
  });
const refusedWith = (result, line) => {
  assert.ok('problems' in result, 'it should have been refused');
  assert.ok(result.problems.includes(line), `expected "${line}" in ${result.problems.join(' | ')}`);
};

test('a made-up database on this computer, with its certificate checked, is allowed', () => {
  const r = decide(good);
  assert.ok('source' in r, JSON.stringify(r));
  assert.equal(r.testServer, false);
  assert.equal(r.source.kind, 'hosted');
  assert.equal(r.source.migration.ssl, 'verify');
});

test('no TLS, or a certificate not checked, is refused, on this computer too', () => {
  refusedWith(decide({ ...good, MIGRATION_DATABASE_SSL: 'off' }), words.tlsRequired);
  refusedWith(decide({ ...good, MIGRATION_DATABASE_SSL: 'no-verify' }), words.tlsRequired);
  const { MIGRATION_DATABASE_CA: _ca, ...noCa } = good;
  refusedWith(decide(noCa), words.tlsRequired);
});

test('CI set, with no test switch, is refused', () => {
  refusedWith(decide({ ...good, CI: '1' }), words.notInCi);
  refusedWith(decide({ ...good, CI: 'true', VITEST: 'true' }), words.notInCi);
});

test('the test switch holds only under the test runner, only on this computer', () => {
  refusedWith(decide({ ...good, [testSwitch]: 'made-up' }), words.switchOutsideTests(testSwitch));
  refusedWith(
    decide({ ...good, [testSwitch]: 'yes', VITEST: 'true' }),
    words.switchValue(testSwitch),
  );
  const remote = 'postgres://owner:made-up-pw@db.example.test:5432/postgres';
  refusedWith(
    decide({ ...good, MIGRATION_DATABASE_URL: remote, [testSwitch]: 'made-up', VITEST: 'true' }),
    words.switchNotLocal(testSwitch),
  );
  // Where it holds (the tests' own authority file, below): CI and no terminal are
  // allowed, and nothing else is relaxed.
  const switched = { ...testAuthority, CI: '1', [testSwitch]: 'made-up', VITEST: 'true' };
  const held = decide({ ...good, ...switched }, { terminal: false });
  assert.ok('source' in held, JSON.stringify(held));
  assert.equal(held.testServer, true);
  refusedWith(
    decide({ ...good, ...switched, MIGRATION_DATABASE_SSL: 'off' }, { terminal: false }),
    words.tlsRequired,
  );
});

// The made-up authority file as scripts/real-postgres.mjs lays it out, in a folder of its own
// inside the repository's .local (REAL_POSTGRES_FOLDER), and copies of it elsewhere.
const scratch = fs.mkdtempSync(path.join(root, '.local', 'transfer-switch-'));
const serverFolder = path.join(scratch, 'pg');
fs.mkdirSync(path.join(serverFolder, 'tls'), { recursive: true });
const authority = path.join(serverFolder, 'tls', 'authority.crt');
fs.writeFileSync(authority, 'made-up certificate\n');
const testAuthority = {
  MIGRATION_DATABASE_CA: authority,
  REAL_POSTGRES_FOLDER: path.relative(root, serverFolder),
};
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'transfer-switch-'));
fs.mkdirSync(path.join(outside, 'tls'));
fs.writeFileSync(path.join(outside, 'tls', 'authority.crt'), 'made-up certificate\n');
test.after(() => {
  fs.rmSync(scratch, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

test('with CI set, the test switch and any other certificate file is refused: every rule stays on', () => {
  const sameText = path.join(scratch, 'copy.crt');
  fs.copyFileSync(authority, sameText);
  const linked = path.join(scratch, 'linked.crt');
  fs.symlinkSync(authority, linked);
  const switched = { CI: '1', [testSwitch]: 'made-up', VITEST: 'true' };
  const others = [
    { MIGRATION_DATABASE_CA: '/made-up/ca.pem' },
    { MIGRATION_DATABASE_CA: sameText, REAL_POSTGRES_FOLDER: testAuthority.REAL_POSTGRES_FOLDER },
    // A server folder outside .local, and its authority file, is not the tests' own.
    {
      MIGRATION_DATABASE_CA: path.join(outside, 'tls', 'authority.crt'),
      REAL_POSTGRES_FOLDER: outside,
    },
    { MIGRATION_DATABASE_CA: path.join(outside, 'tls', 'authority.crt') },
  ];
  for (const other of others) {
    const r = decide({ ...good, ...switched, ...other }, { terminal: false });
    refusedWith(r, words.switchNotTestCertificate(testSwitch));
    refusedWith(r, words.notInCi);
    refusedWith(r, words.needsTerminal);
  }
  // By its real path: a link to the tests' own file is that file.
  const r = decide(
    { ...good, ...switched, ...testAuthority, MIGRATION_DATABASE_CA: linked },
    { terminal: false },
  );
  assert.ok('source' in r, JSON.stringify(r));
});

test('with no terminal, and no test switch, it opens nothing', () => {
  refusedWith(decide(good, { terminal: false }), words.needsTerminal);
});

test('an address kept in .env is refused', () => {
  const r = decide(good, { envFileText: `MIGRATION_DATABASE_URL=${local('owner')}\n` });
  assert.ok('problems' in r);
  assert.ok(
    r.problems.some((line) => line.includes('.env')),
    r.problems.join(' | '),
  );
});

test("the tracker's own project is refused, in every spelling of the address", () => {
  const upper = tracker.toUpperCase();
  const encoded = `%${tracker.charCodeAt(0).toString(16)}${tracker.slice(1)}`;
  const spellings = [
    `postgresql://postgres:made-up-pw@db.${tracker}.supabase.co:5432/postgres`,
    `postgres://postgres:made-up-pw@DB.${upper}.SUPABASE.CO:5432/postgres`,
    `postgres://postgres:made-up-pw@db.${tracker}.supabase.co.:5432/postgres`,
    `postgres://postgres:made-up-pw@db.${encoded}.supabase.co/postgres`,
    `postgres://postgres.${tracker}:made-up-pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`,
    `postgres://postgres.${upper}:made-up-pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`,
  ];
  for (const address of spellings) {
    for (const name of ['MIGRATION_DATABASE_URL', 'PLATFORM_DATABASE_URL']) {
      const r = decide({ ...good, [name]: address });
      assert.ok('problems' in r, `allowed: ${address} as ${name}`);
      const said = r.problems.filter((line) => line.startsWith(`${name}:`));
      assert.ok(said.length > 0, `${address} as ${name}: ${r.problems.join(' | ')}`);
      // The refusal never repeats the address (it may carry its login).
      assert.ok(!r.problems.some((line) => line.includes('made-up-pw')));
    }
  }
});

test('the scripts refuse before reading the export or connecting, and say why', () => {
  const planted = `postgres://postgres:made-up-pw@db.${tracker}.supabase.co:5432/postgres`;
  for (const script of ['transfer-source-export.mjs', 'check-source-totals.mjs']) {
    const r = spawnSync(
      process.execPath,
      [
        '--disable-warning=ExperimentalWarning',
        `scripts/${script}`,
        '--hosted',
        '--from',
        'nothing-here',
        '--league',
        'made-up',
        '--as',
        'owner@example.test',
      ].filter((arg, i, all) => script === 'transfer-source-export.mjs' || i < all.length - 2),
      {
        cwd: root,
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '', ...good, MIGRATION_DATABASE_URL: planted, CI: '1' },
      },
    );
    assert.equal(r.status, 2, `${script}: ${r.stderr}`);
    assert.match(r.stderr, /^MIGRATION_DATABASE_URL: /m, script);
    assert.ok(r.stderr.includes(words.notInCi), script);
    assert.ok(!r.stderr.includes('There is nothing at'), `${script} read the export first`);
    assert.ok(!r.stderr.includes('made-up-pw'), script);
    const both = spawnSync(
      process.execPath,
      [`scripts/${script}`, '--hosted', '--db', 'x', '--from', 'x', '--league', 'x', '--as', 'x'],
      { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } },
    );
    if (script === 'transfer-source-export.mjs') {
      assert.equal(both.status, 2);
      assert.ok(both.stderr.includes(words.hostedAndFolder));
    }
  }
});

// Step 2.271 part 2 (T-883): league:structure and transfer:tracker take --hosted through the
// same guard; each refuses before reading its file or backup, or opening anything.
test('league:structure and transfer:tracker --hosted refuse before reading or connecting, and say why', () => {
  const planted = `postgres://postgres:made-up-pw@db.${tracker}.supabase.co:5432/postgres`;
  // Outside the project's folder, so these reach the guard (a path inside it is refused first).
  const outside = path.join(os.tmpdir(), 'made-up-nothing-here');
  const scripts = {
    'load-league-structure.mjs': ['--from', `${outside}.json`, '--league', 'made-up'],
    'transfer-tracker-games.mjs': [
      '--backup',
      outside,
      '--league',
      'made-up',
      '--season',
      'made-up',
    ],
  };
  for (const [script, args] of Object.entries(scripts)) {
    const go = (extra, env) =>
      spawnSync(
        process.execPath,
        [
          '--disable-warning=ExperimentalWarning',
          `scripts/${script}`,
          ...args,
          '--as',
          'owner@example.test',
          ...extra,
        ],
        { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env } },
      );
    const r = go(
      ['--hosted', '--apply', '--run'].filter((flag) =>
        script === 'load-league-structure.mjs' ? flag !== '--run' : flag !== '--apply',
      ),
      { ...good, MIGRATION_DATABASE_URL: planted, CI: '1' },
    );
    assert.equal(r.status, 2, `${script}: ${r.stderr}`);
    assert.match(r.stderr, /^MIGRATION_DATABASE_URL: /m, script);
    assert.ok(r.stderr.includes(words.notInCi), script);
    assert.ok(!r.stderr.includes('made-up-pw'), script);
    assert.ok(!/no structure file|no backup folder/i.test(r.stderr), `${script} read first`);
    // The app's login on the tracker's project, alone, is refused too.
    const app = go(['--hosted'], { ...good, PLATFORM_DATABASE_URL: planted });
    assert.equal(app.status, 2, script);
    assert.match(app.stderr, /^PLATFORM_DATABASE_URL: /m, script);
    // No terminal (a pipe), or no certificate checked: refused, nothing opened.
    const piped = go(['--hosted'], good);
    assert.equal(piped.status, 2, script);
    assert.ok(piped.stderr.includes(words.needsTerminal), script);
    const { MIGRATION_DATABASE_CA: _ca, ...noCa } = good;
    assert.ok(go(['--hosted'], noCa).stderr.includes(words.tlsRequired), script);
    // The test switch outside the test runner.
    const switched = go(['--hosted'], { ...good, [testSwitch]: 'made-up' });
    assert.ok(switched.stderr.includes(words.switchOutsideTests(testSwitch)), script);
    const both = go(['--hosted', '--db', 'x'], {});
    assert.equal(both.status, 2, script);
    assert.ok(both.stderr.includes(words.hostedAndFolder), script);
  }
  assert.match(structureUsage, /--hosted/);
  assert.match(trackerUsage, /--hosted/);
});

test('with --hosted, a file or folder inside this project is refused before anything is read (review M2)', () => {
  assert.ok(insideFolder(root, root));
  assert.ok(insideFolder(root, path.join(root, '.local', 'alhadi-backup')));
  assert.ok(!insideFolder(root, path.join(os.tmpdir(), 'alhadi-backup')));
  assert.ok(!insideFolder(root, path.join(root, '..', `${path.basename(root)}-backup`)));
  const outside = path.join(os.tmpdir(), 'made-up-nothing-here');
  const inside = path.join(root, '.local', 'made-up-nothing-here');
  const runs = [
    ['load-league-structure.mjs', ['--from', `${inside}.json`], '--from'],
    ['transfer-tracker-games.mjs', ['--backup', inside, '--season', 'made-up'], '--backup'],
    [
      'transfer-tracker-games.mjs',
      ['--backup', outside, '--work', inside, '--season', 'made-up'],
      '--work',
    ],
  ];
  for (const [script, args, option] of runs) {
    for (const extra of [['--hosted'], ['--hosted', '--apply', '--run']]) {
      const r = spawnSync(
        process.execPath,
        [
          '--disable-warning=ExperimentalWarning',
          `scripts/${script}`,
          ...args,
          '--league',
          'made-up',
          '--as',
          'owner@example.test',
          ...extra.filter((flag) =>
            script === 'load-league-structure.mjs' ? flag !== '--run' : flag !== '--apply',
          ),
        ],
        { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...good } },
      );
      assert.equal(r.status, 2, `${script} ${option}: ${r.stderr}`);
      assert.ok(r.stderr.includes(words.insideProject(option)), `${script} ${option}: ${r.stderr}`);
      assert.ok(!r.stderr.includes(words.needsTerminal), `${script} ${option}: guard first`);
    }
  }
  // Without --hosted (made-up runs on this computer) the project's .local stays allowed.
  const local = spawnSync(
    process.execPath,
    [
      '--disable-warning=ExperimentalWarning',
      'scripts/transfer-tracker-games.mjs',
      '--backup',
      inside,
      '--league',
      'made-up',
      '--season',
      'made-up',
      '--as',
      'owner@example.test',
      '--db',
      path.join(os.tmpdir(), 'made-up-no-db'),
    ],
    { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } },
  );
  assert.ok(!local.stderr.includes(words.insideProject('--backup')), local.stderr);
});

test('the words: each refusal and question of --hosted, and the totals check its own', () => {
  // The transfer may be run again after a fault; the totals check only reads (review, L6).
  assert.match(words.unexpected(undefined), /Run the same command again/);
  assert.match(words.unexpected('ECONNRESET'), /\(code ECONNRESET\)/);
  const checkWords = totalsWords.unexpected('57P01');
  assert.match(checkWords, /\(code 57P01\)/);
  assert.match(checkWords, /only reads: nothing was changed/);
  assert.doesNotMatch(checkWords, /first one made|transfer/);
  assert.equal(totalsWords.databaseLine('x'), hostedDatabaseLine('x'));
  assert.match(words.stopped, /Nothing was changed/);
  assert.match(words.notApplied, /^Nothing was changed/);
  assert.match(words.noAnswer, /^Nothing was changed/);
  assert.match(words.confirmApply, /type the league short name/);
  assert.match(words.planHeading, /dry run; nothing was changed yet/);
  // A name read from the database stays on one line, its direction marks shown as spaces.
  assert.equal(
    words.leagueInDatabase('A\nB\u202eC', 'made-up', 'draft'),
    'The league in that database: A B C, short name made-up, unpublished (a draft).',
  );
  assert.match(words.leagueInDatabase('A', 'made-up', 'live'), /status live\.$/);
  assert.match(usage, /--hosted/);
});

test("the ruled forfeits' question takes yes, Enter or no, and nothing else (step 2.287)", () => {
  for (const said of ['', ' ', 'y', 'YES', 'yes '])
    assert.equal(forfeitAnswer(said), 'as-old-site');
  for (const said of ['n', 'No', ' no']) assert.equal(forfeitAnswer(said), 'not-counted');
  for (const said of ['maybe', 'not-counted', 'yess']) assert.equal(forfeitAnswer(said), undefined);
});
