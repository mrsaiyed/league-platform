// Step 2.258: where the source transfer and its totals check may go with --hosted
// (scripts/transfer-hosted-source.mjs), decided before anything connects: each refusal by
// name, the tracker's own project planted in made-up addresses in several spellings. No
// server: nothing here connects. The runs on a real server are in
// tests/real-postgres/transfer-hosted.test.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { hostedTransferSourceFor, testSwitch } from '../scripts/transfer-hosted-source.mjs';
import { hosted as words } from '../scripts/transfer-source-export.messages.mjs';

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
  // Where it holds: CI and no terminal are allowed, and nothing else is relaxed.
  const held = decide(
    { ...good, CI: '1', [testSwitch]: 'made-up', VITEST: 'true' },
    { terminal: false },
  );
  assert.ok('source' in held, JSON.stringify(held));
  assert.equal(held.testServer, true);
  refusedWith(
    decide(
      { ...good, MIGRATION_DATABASE_SSL: 'off', [testSwitch]: 'made-up', VITEST: 'true' },
      { terminal: false },
    ),
    words.tlsRequired,
  );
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
