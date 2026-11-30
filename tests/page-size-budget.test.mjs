// Tests of the public-page size budget (scripts/page-size-budget.mjs, T-161, T-542): a
// planted build in a folder of its own, and the parked exceptions judged by date.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BUDGET_BYTES, isPublicPage, judgePages } from '../scripts/page-size-budget-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const noExceptions = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), 'page-size-allow-')),
  'a.json',
);
fs.writeFileSync(noExceptions, '{"exceptions":[]}');
const measure = (folder) =>
  spawnSync(process.execPath, ['scripts/page-size-budget.mjs', folder, `--allow=${noExceptions}`], {
    cwd: root,
    encoding: 'utf8',
  });

/** A made-up build with one public page whose own script holds `pageBytes` (incompressible). */
function build(pageBytes) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'page-size-'));
  const key = '/[league]/(site)/standings/page';
  fs.mkdirSync(path.join(folder, 'static/chunks'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'server/app/[league]/(site)/standings'), { recursive: true });
  fs.writeFileSync(
    path.join(folder, 'app-path-routes-manifest.json'),
    JSON.stringify({ [key]: '/[league]/standings', '/[league]/admin/page': '/[league]/admin' }),
  );
  fs.writeFileSync(
    path.join(folder, 'build-manifest.json'),
    JSON.stringify({ rootMainFiles: ['static/chunks/main.js'] }),
  );
  fs.writeFileSync(path.join(folder, 'static/chunks/main.js'), 'console.log("main")');
  fs.writeFileSync(
    path.join(folder, 'static/chunks/standings.js'),
    crypto.randomBytes(pageBytes).toString('base64'),
  );
  const entry = { [key.replace(/\/page$/, '')]: ['static/chunks/standings.js'] };
  fs.writeFileSync(
    path.join(folder, `server/app${key}_client-reference-manifest.js`),
    `globalThis.__RSC_MANIFEST={"entryJSFiles":${JSON.stringify(entry)}}`,
  );
  return folder;
}

test('a planted heavy public page fails in plain words, naming the page and its size', () => {
  const run = measure(build(300 * 1024));
  assert.equal(run.status, 1, run.stdout);
  assert.match(
    run.stdout,
    /^FAILED: the public page \/\[league\]\/standings sends \d+\.\d KB of code to the browser \(compressed\), over its budget of 200\.0 KB \(T-161\)\. The largest files: static\/chunks\/standings\.js /m,
  );
});

test('a light public page passes; an admin page is not measured; no build fails', () => {
  const run = measure(build(1024));
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout, /^Within budget: \/\[league\]\/standings sends /m);
  assert.doesNotMatch(run.stdout, /admin/);
  assert.equal(isPublicPage('/[league]/admin/page'), false);
  assert.equal(isPublicPage('/(platform)/page'), true);
  const none = measure(path.join(os.tmpdir(), 'page-size-not-there'));
  assert.equal(none.status, 1);
  assert.match(none.stdout, /^FAILED: there is no complete build at /);
});

test('a parked page may weigh up to its ceiling until its date; heavier, later or stale fails', () => {
  const page = (bytes) => [{ address: '/x', files: [{ file: 'a.js', bytes }] }];
  const exception = {
    address: '/x',
    ceilingKB: 300,
    written: '2026-11-28',
    reviewBy: '2026-12-12',
    reason: 'Made-up reason.',
  };
  const parked = judgePages(page(290 * 1024), [exception], '2026-12-12');
  assert.equal(parked.failed, false);
  assert.match(parked.lines[0], /^Over budget, allowed until 2026-12-12: \/x sends 290\.0 KB/);
  const grown = judgePages(page(301 * 1024), [exception], '2026-12-01');
  assert.equal(grown.failed, true);
  assert.match(grown.lines[0], /grown past its ceiling of 300\.0 KB/);
  const late = judgePages(page(290 * 1024), [exception], '2026-12-13');
  assert.equal(late.failed, true);
  assert.match(late.lines[0], /to be looked at again by 2026-12-12\.$/);
  const stale = judgePages(page(BUDGET_BYTES), [exception], '2026-12-01');
  assert.equal(stale.failed, true);
  assert.match(stale.lines.at(-1), /^FAILED: the exception for \/x .*the page is within budget/);
});

test('every exception in the allow file has an address, a ceiling, a reason and two dates', () => {
  const file = JSON.parse(fs.readFileSync('scripts/page-size-budget-allow.json', 'utf8'));
  for (const e of file.exceptions) {
    assert.match(e.address, /^\//);
    assert.equal(Number.isInteger(e.ceilingKB) && e.ceilingKB > 200, true, e.address);
    assert.match(e.written, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(e.reviewBy, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.reason.length > 40, e.address);
    // T-548 (L1): the ceiling leaves 2 KB of growth over what was measured, no more.
    assert.ok(Number.isInteger(e.measuredBytes), e.address);
    assert.equal(e.ceilingKB, Math.ceil((e.measuredBytes + 2048) / 1024), e.address);
  }
});

test('every public page is measured: signing in and up, confirming, invitations, not found (M7)', () => {
  for (const key of [
    '/(platform)/signin/page',
    '/(platform)/signin/forgot/page',
    '/(platform)/signup/page',
    '/(platform)/signup/code/page',
    '/(platform)/signup/password/page',
    '/(platform)/account/confirm/page',
    '/[league]/invitation/page',
    '/_not-found/page',
  ])
    assert.equal(isPublicPage(key), true, key);
  for (const key of [
    '/(platform)/account/page',
    '/[league]/score/[game]/page',
    '/[league]/admin/page',
  ])
    assert.equal(isPublicPage(key), false, key);
});

test('ci.yml runs the budget on verify’s build and the made-up-secrets build after the browser tests', () => {
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  const at = (text) => {
    const i = ci.indexOf(text);
    assert.ok(i >= 0, `ci.yml does not run ${text}`);
    return i;
  };
  assert.ok(at('node scripts/shipped-pages-scan.mjs') < at('node scripts/page-size-budget.mjs'));
  // scripts/secret-env-build.mjs replaces apps/web/.next, so it comes after every step using it.
  assert.ok(at('npm run test:web:browser') < at('node scripts/secret-env-build.mjs'));
  assert.ok(at('node scripts/secret-env-build.mjs') < at('node scripts/dependency-scan.mjs'));
});
