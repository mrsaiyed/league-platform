// Tests of the committed-secret scan (scripts/secret-scan-rules.mjs, T-537): each shape
// planted fails; the clean tree passes. The planted values are put together from pieces, so
// this file holds none of them whole and the scan of the repository does not find them here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ALLOW_FILE,
  allowProblems,
  findingLine,
  isEnvFile,
  isText,
  PUBLIC_SETTING_NAMES,
  scanFiles,
  SETTING_NAME,
} from '../scripts/secret-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const join = (...parts) => parts.join('');

const planted = [
  ['a private key', join('-----BEGIN ', 'RSA PRIVATE', ' KEY-----\nMIIEmadeup\n')],
  ['a private key', join('-----BEGIN ', 'OPENSSH PRIVATE', ' KEY-----')],
  ['a Supabase secret key', join('sb_', 'secret_', 'MadeUpMadeUp0123')],
  [
    'a signed token (JWT)',
    join('eyJ', 'hbGciOiJIUzI1NiJ9', '.eyJ', 'yb2xlIjoic2VydmljZSJ9', '.madeUpSignature'),
  ],
  ['a Stripe key', join('sk_', 'live_', '51MadeUpMadeUp')],
  ['a Stripe key', join('rk_', 'live_', '51MadeUpMadeUp')],
  ['an AWS access key', join('AKIA', 'MADEUPMADEUP0123')],
  [
    'an AWS secret access key',
    join('aws_secret_', 'access_key = ', 'a'.repeat(20), 'B/+9'.repeat(5)),
  ],
];

test('each secret shape planted in a tracked file fails, naming the file, line and shape', () => {
  for (const [what, value] of planted) {
    const text = `const fine = 1;\nconst key = '${value}';\n`;
    const { findings } = scanFiles([{ file: 'apps/web/src/made-up.ts', text }], []);
    assert.equal(findings.length, 1, `${what}: ${value}`);
    assert.equal(findings[0].what, what);
    assert.equal(findings[0].line, 2);
    const line = findingLine(findings[0]);
    assert.match(
      line,
      new RegExp(
        `^FAILED: apps/web/src/made-up\\.ts:2 has what looks like ${what.replace(/[()]/g, '\\$&')}`,
      ),
    );
    // Never the whole value.
    assert.ok(!line.includes(value.trim()), line);
  }
});

test('a tracked .env file fails; an example does not', () => {
  for (const file of ['.env', '.env.local', 'apps/web/.env.production', '.env.staging']) {
    assert.equal(isEnvFile(file), true, file);
    const { findings } = scanFiles([{ file, text: 'APP_ENV=local\n' }], []);
    assert.match(findingLine(findings[0]), /is a \.env file in the repository/);
  }
  for (const file of ['.env.example', 'apps/web/.env.sample', 'docs/env.md', 'src/.envelope.ts'])
    assert.equal(isEnvFile(file), false, file);
});

test('an allowed made-up value passes only in its own file; a stale allow is reported', () => {
  const value = join('sb_', 'secret_', 'fake_for_tests_only');
  const allow = [
    { file: 'a.test.ts', text: value, reason: 'made up' },
    { file: 'gone.test.ts', text: value, reason: 'made up' },
  ];
  const files = [
    { file: 'a.test.ts', text: `k = '${value}'` },
    { file: 'b.test.ts', text: `k = '${value}'` },
    { file: ALLOW_FILE, text: JSON.stringify(allow) },
  ];
  const { findings, unusedAllows } = scanFiles(files, allow);
  assert.deepEqual(
    findings.map((f) => f.file),
    ['b.test.ts'],
  );
  assert.deepEqual(unusedAllows, [allow[1]]);
  // A value not on the list, written into the list's own file, is still found.
  const other = join('sk_', 'live_', 'NotOnTheList123');
  const sneaked = scanFiles([{ file: ALLOW_FILE, text: other }], allow).findings;
  assert.equal(sneaked.length, 1);
});

test('binary files are not read; an allow entry needs a file, a text and a reason', () => {
  assert.equal(isText(Buffer.from([0x89, 0x50, 0x00, 0x47])), false);
  assert.equal(isText(Buffer.from([0x89, 0x50, 0x00, 0x47]), 'logo.png'), false);
  assert.equal(isText(Buffer.from('plain words')), true);
  assert.deepEqual(scanFiles([{ file: 'logo.png', text: null }], []).findings, []);
  assert.deepEqual(allowProblems([{ file: 'a', text: 'b', reason: 'c' }]), []);
  assert.equal(allowProblems([{ file: 'a', text: 'b' }]).length, 1);
  assert.equal(allowProblems({}).length, 1);
});

test('the clean tree passes', () => {
  const run = spawnSync(process.execPath, ['scripts/secret-scan.mjs'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /^Passed: no secret-shaped text in the \d+ tracked files\.$/m);
});

// The step 2.99 review's own cases (H1): each was missed before, each is found now.
const reviewCases = [
  [
    'a database address with a password',
    join(
      'PLATFORM_DATABASE_URL=postgresql://',
      'postgres.abcdefghijklmnop:R3al',
      'Passw0rd@aws-0-eu-west-2.pooler.supabase.com:6543/postgres',
    ),
  ],
  ['a Resend key', join('re_', 'AbCdEf12_3456789GhIjKlMnOpQrStUv')],
  ['a Stripe webhook secret', join('wh', 'sec_AbCdEf1234567890AbCdEf1234567890')],
  [
    'a secret setting with a value',
    join('SESSION_SECRET', '=', '9f8e7d6c5b4a39281706f5e4d3c2b1a0'),
  ],
  ['a Stripe key', join('rk_', 'test_', '51MadeUpMadeUp')],
  ['a Stripe key', join('sk_', 'test_', '51MadeUpMadeUp')],
  ['a GitHub token', join('gh', 'p_', 'A'.repeat(36))],
  ['a GitHub token', join('gh', 'o_', 'B'.repeat(36))],
  ['a GitHub token', join('github', '_pat_', '11ABCDEFG0', 'x'.repeat(40))],
  ['a Google key', join('AI', 'za', 'SyA-madeUpMadeUpMadeUpMadeUp0123456')],
  ['a Slack token', join('xo', 'xb-', '1234567890-made-up-made-up')],
  ['a Slack token', join('xo', 'xp-', '1234567890-made-up-made-up')],
];

test('the review cases of each vendor shape and setting fail (H1)', () => {
  for (const [what, value] of reviewCases) {
    const { findings } = scanFiles([{ file: 'planted/x.ts', text: `${value}\n` }], []);
    assert.ok(
      findings.some((f) => f.what === what),
      `${what} not found in ${value.slice(0, 16)}: ${JSON.stringify(findings.map((f) => f.what))}`,
    );
  }
  // An address with no password, or one put in from a setting, holds no secret.
  for (const text of ['postgres://made-up@db.example.test/x', 'postgres://app:${secret}@db/x'])
    assert.deepEqual(scanFiles([{ file: 'x.ts', text }], []).findings, [], text);
});

test('every secret setting the web app and the worker read is caught when given a value', () => {
  const names = new Set();
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        const text = fs.readFileSync(file, 'utf8');
        for (const m of text.matchAll(new RegExp(`\\b${SETTING_NAME.source}\\b`, 'g')))
          names.add(m[0]);
      }
    }
  };
  walk(path.join(root, 'apps/web/src'));
  walk(path.join(root, 'apps/worker/src'));
  for (const name of ['SESSION_SECRET', 'PLATFORM_DATABASE_URL', 'RESEND_API_KEY', 'DATABASE_URL'])
    assert.ok(names.has(name), `the search found ${name}`);
  for (const name of names) {
    if (PUBLIC_SETTING_NAMES.includes(name)) continue;
    for (const text of [
      `${name}=madeUpMadeUp0123456789`,
      `${name}: 'madeUpMadeUp0123456789'`,
      `{"${name}": "madeUpMadeUp0123456789"}`,
    ]) {
      const { findings } = scanFiles([{ file: 'planted/x.env.ts', text }], []);
      assert.equal(findings.length, 1, text);
    }
  }
  // A reference to the setting is not a value.
  for (const text of [
    'SESSION_SECRET: process.env.SESSION_SECRET',
    'SESSION_SECRET="$SESSION_SECRET"',
  ])
    assert.deepEqual(scanFiles([{ file: 'x.ts', text }], []).findings, [], text);
});

test('an allow entry covers its one text: a new secret in the same file fails (M1)', () => {
  const allowed = join('sb_', 'secret_', 'fake_for_tests_only');
  const allow = [{ file: 'a.test.ts', text: allowed, reason: 'made up' }];
  const text = `k = '${allowed}';\nother = '${join('gh', 'p_', 'C'.repeat(36))}';\n`;
  const { findings } = scanFiles([{ file: 'a.test.ts', text }], allow);
  assert.deepEqual(
    findings.map((f) => [f.line, f.what]),
    [[2, 'a GitHub token']],
  );
});

test("a private key's allow entry covers that key's body only, not a second key (M1)", () => {
  const block = (body) =>
    join('-----BEGIN ', 'PRIVATE KEY-----\n', body, '\n-----END ', 'PRIVATE KEY-----');
  const first = block('MADEUPkeykeykey');
  const allow = [{ file: 'cert.test.ts', text: first, reason: 'made up' }];
  assert.deepEqual(scanFiles([{ file: 'cert.test.ts', text: first }], allow).findings, []);
  const second = block('MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7');
  const { findings } = scanFiles([{ file: 'cert.test.ts', text: `${first}\n${second}\n` }], allow);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 4);
  // The old entry, the first line alone, no longer lets anything through.
  const header = [
    { file: 'cert.test.ts', text: join('-----BEGIN ', 'PRIVATE KEY-----'), reason: 'x' },
  ];
  assert.equal(scanFiles([{ file: 'cert.test.ts', text: second }], header).findings.length, 1);
});

test('escaped, joined and split secrets are found; NUL bytes skip only binary kinds (M2)', () => {
  const cases = [
    join("'eyJ", 'hbGciOiJIUzI1NiJ9.', "' +\n  'eyJ", 'yb2xlIjoic2VydmljZSJ9', ".madeUpSignature'"),
    join('"sb\\u005f', 'secret_Qw3rTy9876abcdEF"'),
    join("'sb_", "secret_' + '", "Qw3rTy9876abcdEF'"),
    join('{"aws_secret_', 'access_key": "', 'wJalrXUtnFEMI/K7MDENG/', 'bPxRfiCYEXAMPLEKEY"}'),
    join('eyJ', 'hbGciOiJIUzI1NiJ9\\u002e', 'eyJyb2xlIjoic2VydmljZSJ9.madeUpSignature'),
  ];
  for (const text of cases) {
    const { findings } = scanFiles([{ file: 'planted/x.ts', text }], []);
    assert.equal(findings.length, 1, text);
  }
  const nul = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(join('-----BEGIN ', 'PRIVATE KEY-----')),
  ]);
  for (const file of ['key.der', 'key.p12', 'notes.txt'])
    assert.equal(isText(nul, file), true, file);
  for (const file of ['a.png', 'b.JPG', 'c.woff2', 'd.pdf', 'e.zip', 'f.ico', 'g.woff', 'h.jpeg'])
    assert.equal(isText(nul, file), false, file);
  for (const file of [
    '.envrc',
    '.env-prod',
    'prod.env',
    'apps/web/.env-local',
    'config/staging.env',
  ])
    assert.equal(isEnvFile(file), true, file);
  for (const file of ['example.env', '.env-example', 'sample.env', '.env.template', 'src/env.ts'])
    assert.equal(isEnvFile(file), false, file);
});
