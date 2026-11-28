// The extra web build of step 2.99 (T-540): builds the web app with every secret setting it
// reads set to a made-up value of its own (BUILD_ENV_SECRETS), then runs the shipped-pages
// scan looking for those values too, so a setting the build writes into browser code is
// caught, not only a value written into code (scripts/shipped-pages-scan.mjs, T-538).
//
//   node scripts/secret-env-build.mjs
//
// Made-up values only (T-201): nothing here is real, and the build talks to no service.
// It replaces apps/web/.next, so ci.yml runs it after every step that uses that build.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_ENV_SECRETS } from './shipped-pages-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'apps/web');
const nextBin = createRequire(path.join(app, 'package.json')).resolve('next/dist/bin/next');

const env = { ...process.env, APP_ENV: 'test', NEXT_TELEMETRY_DISABLED: '1' };
for (const { name, value } of BUILD_ENV_SECRETS) env[name] = value;

const build = spawnSync(process.execPath, [nextBin, 'build'], {
  cwd: app,
  env,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (build.status !== 0) {
  console.log(`${build.stdout ?? ''}${build.stderr ?? ''}`.slice(-4000));
  console.log('FAILED: the web app did not build with the made-up secret settings set.');
  process.exit(1);
}
const scan = spawnSync(process.execPath, ['scripts/shipped-pages-scan.mjs', '--build-env'], {
  cwd: root,
  stdio: 'inherit',
});
process.exitCode = scan.status ?? 1;
