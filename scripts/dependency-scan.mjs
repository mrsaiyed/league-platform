// The dependency scan of every change (T9 §3, step 2.99, T-536): asks npm's advisory list
// about the packages of the root lockfile (the web app, the worker and every workspace) and
// of apps/varsity-hosted (not a workspace, with a lockfile of its own), and fails when a
// shipped package has a moderate or worse advisory. scripts/dependency-scan-rules.mjs
// decides; this file only runs npm and prints.
//
//   node scripts/dependency-scan.mjs
//
// It reads the lockfiles only: nothing is installed or changed. It needs npm's registry.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeAudits } from './dependency-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** `npm audit --json` in `folder`, parsed; null when it printed nothing readable. */
function audit(folder, extra) {
  // npm audit ends with 1 when it finds anything, so its exit code says nothing here.
  const run = spawnSync(npm, ['audit', '--json', ...extra], {
    cwd: folder,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  try {
    return JSON.parse(run.stdout);
  } catch {
    return null;
  }
}

const places = [
  { place: 'the root lockfile (web app, worker, packages)', folder: root },
  { place: 'apps/varsity-hosted', folder: path.join(root, 'apps/varsity-hosted') },
].map(({ place, folder }) => ({
  place,
  all: audit(folder, []),
  shipped: audit(folder, ['--omit=dev']),
}));

const allowed = JSON.parse(
  fs.readFileSync(path.join(root, 'scripts/dependency-scan-allow.json'), 'utf8'),
).exceptions;
const { failed, lines } = judgeAudits(places, allowed);
for (const line of lines) console.log(line);
if (failed) {
  console.log('The dependency scan failed: see the FAILED lines above.');
  process.exitCode = 1;
}
