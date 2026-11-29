// The worker's own type check (T9 §3 "a build of the web app and worker", step 2.99,
// T-539). The worker runs its TypeScript as it is, with Node's type stripping, so it has no
// build step: a type check of apps/worker and everything it loads is its build. Run as a
// step of its own in ci.yml, so a worker that does not check is named as that, apart from
// the rest of the type check.
//
//   node scripts/worker-check.mjs [tsconfig]
//
// The tsconfig is apps/worker/tsconfig.json unless given (tests/worker-check.test.mjs gives
// one with a planted mistake).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const project = path.resolve(process.argv[2] ?? path.join(root, 'apps/worker/tsconfig.json'));
const tsc = path.join(root, 'node_modules/typescript/bin/tsc');

const run = spawnSync(
  process.execPath,
  [tsc, '--noEmit', '--pretty', 'false', '--project', project],
  {
    cwd: root,
    encoding: 'utf8',
  },
);
const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
if (run.status === 0) {
  console.log('Passed: the worker and everything it loads type-check.');
} else {
  const errors = output.split('\n').filter((line) => /error TS\d+/.test(line));
  console.log(
    `FAILED: the worker does not type-check (${errors.length || 'some'} error${errors.length === 1 ? '' : 's'}), so it would not start or would go wrong at run time:`,
  );
  console.log(output);
  process.exitCode = 1;
}
