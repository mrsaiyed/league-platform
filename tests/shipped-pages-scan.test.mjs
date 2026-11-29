// Tests of the shipped-pages scan (scripts/shipped-pages-scan.mjs, T-538): planted built
// files in a folder of their own, and the list of made-up values kept true to where the
// test setup sets them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BUILD_ENV_SECRETS,
  MADE_UP_SECRETS,
  isShippedText,
  PUBLIC_SETTINGS,
  scanShipped,
} from '../scripts/shipped-pages-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scan = (folder, ...flags) =>
  spawnSync(process.execPath, ['scripts/shipped-pages-scan.mjs', folder, ...flags], {
    cwd: root,
    encoding: 'utf8',
  });

/** A made-up build (apps/web/.next): a static folder with a chunk and a stylesheet. */
function build(chunk) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'shipped-pages-'));
  fs.mkdirSync(path.join(folder, 'static/chunks/app'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'static/chunks/app/page-1a2b.js'), chunk);
  fs.writeFileSync(path.join(folder, 'static/chunks/main.css'), 'body{color:#111}');
  return folder;
}

test('a planted made-up secret in a built chunk fails, naming the file in plain words', () => {
  const folder = build('self.__next_f.push([1,"key:made-up-supabase-secret-key-abc123"])');
  const run = scan(folder);
  assert.equal(run.status, 1, run.stdout);
  assert.match(
    run.stdout,
    /^FAILED: apps\/web\/\.next\/static\/chunks\/app\/page-1a2b\.js holds a made-up secret value of the test setup \("made-up-supabase-secret-key"\): every visitor's browser is sent this file\./m,
  );
});

test('every made-up value is found, and a secret shape too', () => {
  for (const { value } of MADE_UP_SECRETS) {
    const found = scanShipped([{ file: 'a.js', text: `x="${value}-run1"` }]);
    assert.equal(found.length >= 1, true, value);
  }
  const shaped = scanShipped([{ file: 'a.js', text: ['sk_', 'live_', '51MadeUpMadeUp'].join('') }]);
  assert.deepEqual(
    shaped.map((f) => f.what),
    ['a Stripe key'],
  );
});

test('a clean build passes; no build, or one with no scripts, fails', () => {
  const clean = scan(build('console.log("a page")'));
  assert.equal(clean.status, 0, clean.stdout);
  assert.match(clean.stdout, /^Passed: no secret in the 2 files the browser is sent\.$/m);
  const none = scan(path.join(os.tmpdir(), 'shipped-pages-not-there'));
  assert.equal(none.status, 1);
  assert.match(none.stdout, /^FAILED: there is no build at /);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'shipped-pages-'));
  assert.equal(scan(empty).status, 1);
});

test('each made-up value is still set where the list says', () => {
  for (const { value, setIn } of MADE_UP_SECRETS) {
    const text = fs.readFileSync(path.join(root, setIn), 'utf8');
    assert.ok(text.includes(value), `${value} is no longer in ${setIn}`);
  }
});

// T-540: the extra build with the made-up settings in its environment.
test('with --build-env, a made-up setting of the build in a chunk fails, naming the setting', () => {
  const session = BUILD_ENV_SECRETS.find((s) => s.name === 'SESSION_SECRET');
  const folder = build(`const s="${session.value}"`);
  assert.equal(scan(folder).status, 0, 'without --build-env the build setting is not looked for');
  const run = scan(folder, '--build-env');
  assert.equal(run.status, 1, run.stdout);
  assert.match(
    run.stdout,
    /^FAILED: apps\/web\/\.next\/static\/chunks\/app\/page-1a2b\.js holds the build's made-up SESSION_SECRET setting /m,
  );
  for (const { name, value } of BUILD_ENV_SECRETS) {
    assert.equal(
      scanShipped([{ file: 'a.js', text: value }], BUILD_ENV_SECRETS).length >= 1,
      true,
      name,
    );
  }
});

test('every secret setting the web app reads is set by the extra build', () => {
  const names = new Set();
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        const text = fs.readFileSync(file, 'utf8');
        for (const m of text.matchAll(
          /\b[A-Z][A-Z0-9_]*(?:SECRET|_KEY|DATABASE_URL|PASSWORD|TOKEN)[A-Z0-9_]*\b/g,
        ))
          names.add(m[0]);
      }
    }
  };
  walk(path.join(root, 'apps/web/src'));
  assert.ok(names.has('SESSION_SECRET'), 'the search found the settings');
  const set = new Set(BUILD_ENV_SECRETS.map((s) => s.name));
  for (const name of names) {
    if (!PUBLIC_SETTINGS.includes(name))
      assert.ok(set.has(name), `the extra build does not set ${name}`);
  }
});

test('prerendered pages and every .rsc are read too: the review plant fails (M4)', () => {
  // The review's plant: a page.rsc holding two secrets, beside a clean a.js.
  const folder = build('console.log("a page")');
  fs.mkdirSync(path.join(folder, 'server/app/league'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'cache'), { recursive: true });
  const both = `0:["$","p",null,{"k":"${['sb_', 'secret_', 'Qw3rTy9876abcdEF'].join('')}","r":"made-up-resend-key"}]`;
  fs.writeFileSync(path.join(folder, 'server/app/league/page.rsc'), both);
  fs.writeFileSync(path.join(folder, 'server/app/league.html'), '<p>made-up-resend-key</p>');
  fs.writeFileSync(path.join(folder, 'server/app/league.body'), 'made-up-resend-key');
  fs.writeFileSync(path.join(folder, 'server/app/league.segments.rsc'), 'made-up-resend-key');
  fs.writeFileSync(path.join(folder, 'cache/old.rsc'), 'made-up-resend-key');
  const run = scan(folder);
  assert.equal(run.status, 1, run.stdout);
  for (const file of ['league/page.rsc', 'league.html', 'league.body', 'league.segments.rsc'])
    assert.match(
      run.stdout,
      new RegExp(`^FAILED: apps/web/\\.next/server/app/${file.replace('.', '\\.')} holds`, 'm'),
      file,
    );
  assert.match(
    run.stdout,
    /page\.rsc holds what looks like a Supabase secret key|page\.rsc holds a Supabase secret key/,
  );
  assert.doesNotMatch(run.stdout, /cache\/old\.rsc/);
  assert.equal(isShippedText('server/app/x.js'), false);
  assert.equal(isShippedText('server/chunks/x.rsc'), true);
});
