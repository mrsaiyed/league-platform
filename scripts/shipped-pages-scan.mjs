// The shipped-pages scan (T-30, T4 §12, step 2.99, T-538): after the web app is built, reads
// every file in apps/web/.next/static, which is sent to visitors' browsers as it is, and
// fails on a made-up secret value of the test setup or anything shaped like a secret
// (scripts/shipped-pages-scan-rules.mjs).
//
//   node scripts/shipped-pages-scan.mjs [folder] [--build-env]
//
// The folder is apps/web/.next/static unless given. --build-env also looks for the made-up
// settings scripts/secret-env-build.mjs builds with (BUILD_ENV_SECRETS, T-540). No build
// there fails: a scan of nothing proves nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILD_ENV_SECRETS,
  findingLine,
  isShippedText,
  scanShipped,
} from './shipped-pages-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const given = args.find((a) => !a.startsWith('--'));
const folder = path.resolve(given ?? path.join(root, 'apps/web/.next'));
const buildEnv = args.includes('--build-env') ? BUILD_ENV_SECRETS : [];

let names;
try {
  names = fs.readdirSync(folder, { recursive: true, withFileTypes: true });
} catch {
  console.log(`FAILED: there is no build at ${folder}; run the web app's build first.`);
  process.exit(1);
}
const files = names
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)))
  .map((file) => file.split(path.sep).join('/'))
  .filter(isShippedText)
  .map((file) => ({ file, text: fs.readFileSync(path.join(folder, file), 'utf8') }));
if (!files.some((f) => f.file.startsWith('static/') && f.file.endsWith('.js'))) {
  console.log(`FAILED: ${folder}/static holds no script files; the build there is not complete.`);
  process.exit(1);
}

const findings = scanShipped(files, buildEnv);
for (const finding of findings) console.log(findingLine(finding));
if (findings.length) {
  console.log('The shipped-pages scan failed: see the FAILED lines above.');
  process.exitCode = 1;
} else {
  console.log(`Passed: no secret in the ${files.length} files the browser is sent.`);
}
