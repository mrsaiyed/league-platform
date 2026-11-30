// Tests of the worker's type check (scripts/worker-check.mjs, T-539): a planted mistake in
// code that uses the worker fails in plain words; the worker as it is passes. The planted
// project sits in the git-ignored .local folder, so it finds the repository's own types.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = (...args) =>
  spawnSync(process.execPath, ['scripts/worker-check.mjs', ...args], {
    cwd: root,
    encoding: 'utf8',
  });

test('a planted type mistake against the worker fails, naming the file', () => {
  fs.mkdirSync(path.join(root, '.local'), { recursive: true });
  const folder = fs.mkdtempSync(path.join(root, '.local', 'worker-check-'));
  try {
    fs.writeFileSync(
      path.join(folder, 'planted.ts'),
      "import type { WorkerHealth } from '../../apps/worker/index.ts';\n" +
        "export const health: WorkerHealth = 'not a health report';\n",
    );
    fs.writeFileSync(
      path.join(folder, 'tsconfig.json'),
      JSON.stringify({
        extends: '../../apps/worker/tsconfig.json',
        include: ['../../apps/worker/**/*.ts', 'planted.ts'],
      }),
    );
    const run = check(path.join(folder, 'tsconfig.json'));
    assert.equal(run.status, 1, run.stdout);
    assert.match(run.stdout, /^FAILED: the worker does not type-check \(1 error\)/);
    assert.match(run.stdout, /planted\.ts\(2,14\): error TS2322/);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('the worker as it is passes', () => {
  const run = check();
  assert.equal(run.status, 0, run.stdout);
  assert.equal(run.stdout.trim(), 'Passed: the worker and everything it loads type-check.');
});
