// The public-page size budget (T8 §8, T-161, step 2.99, T-542): after the web app is built,
// adds up the code the browser is sent for each public page (the scripts every page loads
// and the page's own, compressed as they travel) and fails when one is over the budget
// (scripts/page-size-budget-rules.mjs).
//
//   node scripts/page-size-budget.mjs [build folder] [--sizes] [--allow=file]
//
// --sizes prints each page's bytes; --allow reads another list of exceptions (the tests).
//
// The build folder is apps/web/.next unless given. No build there, or no public page in it,
// fails: a check of nothing proves nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { entryFiles, isPublicPage, judgePages } from './page-size-budget-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const given = process.argv.slice(2).find((a) => !a.startsWith('--'));
const build = path.resolve(given ?? path.join(root, 'apps/web/.next'));

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(build, file), 'utf8'));
let routes;
let main;
try {
  routes = readJson('app-path-routes-manifest.json');
  main = readJson('build-manifest.json').rootMainFiles ?? [];
} catch {
  console.log(`FAILED: there is no complete build at ${build}; run the web app's build first.`);
  process.exit(1);
}

const sizes = new Map();
const compressed = (file) => {
  if (!sizes.has(file)) sizes.set(file, gzipSync(fs.readFileSync(path.join(build, file))).length);
  return sizes.get(file);
};

const pages = [];
for (const [key, address] of Object.entries(routes)) {
  if (!isPublicPage(key)) continue;
  const manifest = path.join(build, 'server/app', `${key}_client-reference-manifest.js`);
  const own = fs.existsSync(manifest) ? entryFiles(fs.readFileSync(manifest, 'utf8')) : null;
  if (!own) {
    console.log(`FAILED: the build has no list of the scripts ${address} loads (${manifest}).`);
    process.exit(1);
  }
  const files = [...new Set([...main, ...own])].map((file) => ({ file, bytes: compressed(file) }));
  pages.push({ address, files });
}
if (!pages.length) {
  console.log(`FAILED: the build at ${build} has no public page; nothing was measured.`);
  process.exit(1);
}

const allowFile = process.argv.find((a) => a.startsWith('--allow='))?.slice('--allow='.length);
const allowed = JSON.parse(
  fs.readFileSync(allowFile ?? path.join(root, 'scripts/page-size-budget-allow.json'), 'utf8'),
).exceptions;
if (process.argv.includes('--sizes')) {
  for (const { address, files } of pages)
    console.log(
      address,
      files.reduce((sum, f) => sum + f.bytes, 0),
    );
}
const { failed, lines } = judgePages(pages, allowed);
for (const line of lines) console.log(line);
if (failed) {
  console.log('The public-page size budget failed: see the FAILED lines above.');
  process.exitCode = 1;
}
