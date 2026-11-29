// scripts/check-source-totals.mjs (step 2.80): the options and the --report rules, run on a
// made-up folder in a fresh temporary folder. The check itself is tested on the made-up
// database in packages/database/src/transfers/source-totals.test.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-source-totals.mjs', import.meta.url));
const run = (...args) =>
  spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', script, ...args], {
    encoding: 'utf8',
  });
function makeFolder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'faraj-totals-'));
  const folder = path.join(root, 'export');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'teams.json'), '[]');
  return { root, folder };
}

test('it says what is missing, and writes nothing', () => {
  const r = run('--league', 'x');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Say --from/);
  const h = run('--help');
  assert.equal(h.status, 0);
  assert.match(h.stdout, /It only reads/);
});

test('--report refuses a name already there and a name with a path, before reading anything', () => {
  const { root, folder } = makeFolder();
  const taken = run('--from', folder, '--league', 'x', '--report', 'teams.json');
  assert.equal(taken.status, 2);
  assert.match(taken.stderr, /already there, and the report never replaces anything/);
  assert.equal(fs.readFileSync(path.join(folder, 'teams.json'), 'utf8'), '[]');
  for (const name of ['', '.', '..', '../x']) {
    const r = run('--from', folder, '--league', 'x', '--report', name);
    assert.equal(r.status, 2, name);
    assert.match(r.stderr, /plain file name/);
  }
  fs.rmSync(root, { recursive: true });
});

test('an export that cannot be read whole stops the check, and no report is made', () => {
  const { root, folder } = makeFolder();
  const r = run('--from', folder, '--league', 'x', '--report', 'totals.txt');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /could not be read whole/);
  assert.equal(fs.existsSync(path.join(folder, 'totals.txt')), false);
  fs.rmSync(root, { recursive: true });
});
