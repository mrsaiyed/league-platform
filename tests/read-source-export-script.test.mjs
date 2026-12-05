// scripts/read-source-export.mjs, the --report name rules (step 2.78 fix round), run on a
// made-up folder in a fresh temporary folder: the report never replaces or follows anything.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/read-source-export.mjs', import.meta.url));

function makeFolder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'faraj-report-'));
  const folder = path.join(root, 'export');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'teams.json'), '[]');
  fs.mkdirSync(path.join(folder, 'inner'));
  return { root, folder };
}
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('--report writes a new plain name inside the folder', () => {
  const { root, folder } = makeFolder();
  const r = run('--from', folder, '--report', 'report.txt');
  assert.match(r.stdout, /The report was also written to/);
  assert.match(fs.readFileSync(path.join(folder, 'report.txt'), 'utf8'), /could not be read/);
  fs.rmSync(root, { recursive: true });
});

test('--report refuses a name already there, and leaves that file as it was', () => {
  const { root, folder } = makeFolder();
  const r = run('--from', folder, '--report', 'teams.json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /already there, and the report never replaces anything/);
  assert.doesNotMatch(r.stderr, /at .*\.mjs|Error:/);
  assert.equal(fs.readFileSync(path.join(folder, 'teams.json'), 'utf8'), '[]');
  fs.rmSync(root, { recursive: true });
});

test('--report does not follow a link out of the folder', () => {
  const { root, folder } = makeFolder();
  const outside = path.join(root, 'outside.txt');
  fs.writeFileSync(outside, 'keep me');
  fs.symlinkSync(outside, path.join(folder, 'link.txt'));
  fs.symlinkSync(path.join(root, 'nowhere.txt'), path.join(folder, 'dangling.txt'));
  for (const name of ['link.txt', 'dangling.txt']) {
    const r = run('--from', folder, '--report', name);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /already there/);
  }
  assert.equal(fs.readFileSync(outside, 'utf8'), 'keep me');
  assert.equal(fs.existsSync(path.join(root, 'nowhere.txt')), false);
  fs.rmSync(root, { recursive: true });
});

test('--report refuses an empty name, . and .., a folder name and a name with a path', () => {
  const { root, folder } = makeFolder();
  for (const name of ['', '.', '..', 'inner', '../x', path.join(root, 'abs.txt')]) {
    const r = run('--from', folder, '--report', name);
    assert.equal(r.status, 2, `name "${name}"`);
    assert.doesNotMatch(r.stderr, /at .*\.mjs|EISDIR|Error:/, `name "${name}"`);
    assert.match(r.stderr, /already there|plain file name/, `name "${name}"`);
  }
  assert.deepEqual(fs.readdirSync(folder).sort(), ['inner', 'teams.json']);
  fs.rmSync(root, { recursive: true });
});

test('takes the hand-over file faraj_data.json by its path, among loose files (step 2.301)', () => {
  const sample = fileURLToPath(new URL('./real-postgres/made-up-hand-over.json', import.meta.url));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'Temp1_hand-over-'));
  const file = path.join(root, 'faraj_data.json');
  fs.copyFileSync(sample, file);
  // Other files of the hand-over lie beside it, as an opened zip leaves them in Temp.
  fs.writeFileSync(path.join(root, 'README.txt'), 'made up');
  fs.writeFileSync(path.join(root, 'teams.json'), 'not this one');
  const r = run('--from', file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^The export was read in full\. Nothing was changed anywhere\./);
  assert.doesNotMatch(r.stdout, /teams\.json/);
  assert.match(run('--help').stdout, /--from <folder, or a file such as faraj_data\.json>/);
  fs.rmSync(root, { recursive: true });
});
