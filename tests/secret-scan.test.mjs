// Tests of the committed-secret scan (scripts/secret-scan-rules.mjs, T-537): each shape
// planted fails; the clean tree passes. The planted values are put together from pieces, so
// this file holds none of them whole and the scan of the repository does not find them here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ALLOW_FILE,
  allowProblems,
  findingLine,
  isEnvFile,
  isText,
  scanFiles,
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
  ['a live Stripe key', join('sk_', 'live_', '51MadeUpMadeUp')],
  ['a live Stripe key', join('rk_', 'live_', '51MadeUpMadeUp')],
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
