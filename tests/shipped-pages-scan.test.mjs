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
import { MADE_UP_SECRETS, scanShipped } from '../scripts/shipped-pages-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scan = (folder) =>
  spawnSync(process.execPath, ['scripts/shipped-pages-scan.mjs', folder], {
    cwd: root,
    encoding: 'utf8',
  });

/** A made-up build: a static folder with a chunk and a stylesheet. */
function build(chunk) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'shipped-pages-'));
  fs.mkdirSync(path.join(folder, 'chunks/app'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'chunks/app/page-1a2b.js'), chunk);
  fs.writeFileSync(path.join(folder, 'chunks/main.css'), 'body{color:#111}');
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
    ['a live Stripe key'],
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
