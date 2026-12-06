// T-1032: a command or read is tested by a test beside it, or by a database test that imports it.
// This check finds every file under packages/core/src/modules/*/{commands,queries} (not a test,
// not an index) and requires that some *.test.ts in packages/ or apps/ imports that very file
// (a relative import, with or without .js/.ts). A file is never left out by being re-exported
// from an index: the import must name the file itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Named exceptions: files no test imports today. Each needs a reason; the list only shrinks.
export const untestedToday = new Map([]);

function walk(dir, keep, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, keep, out);
    else if (keep(full)) out.push(full);
  }
  return out;
}

const modules = path.join(root, 'packages/core/src/modules');
const commandFiles = walk(
  modules,
  (f) =>
    /\/modules\/[^/]+\/(commands|queries)\/[^/]+\.ts$/.test(f) &&
    !f.endsWith('.test.ts') &&
    !f.endsWith('/index.ts'),
);

const importPattern = /(?:from|import)\s*\(?\s*['"](\.[^'"]*)['"]/g;

function importedFiles() {
  const seen = new Set();
  const tests = ['packages', 'apps'].flatMap((d) =>
    walk(path.join(root, d), (f) => f.endsWith('.test.ts')),
  );
  for (const file of tests) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(importPattern)) {
      const base = path.resolve(path.dirname(file), m[1]).replace(/\.(js|ts)$/, '');
      seen.add(base);
    }
  }
  return seen;
}

test('every core command and read file is imported by some test', () => {
  assert.ok(commandFiles.length > 150, 'the check found the command files');
  const imported = importedFiles();
  const missing = commandFiles
    .map((f) => path.relative(root, f))
    .filter((rel) => !imported.has(path.join(root, rel.replace(/\.ts$/, ''))))
    .filter((rel) => !untestedToday.has(rel));
  assert.deepEqual(missing, [], `no test imports these files (T-1032): ${missing.join(', ')}`);
});

test('a named exception is still untested and still exists', () => {
  const imported = importedFiles();
  for (const [rel, reason] of untestedToday) {
    assert.ok(reason.length > 10, `${rel} needs a reason`);
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} no longer exists: remove its exception`);
    assert.ok(
      !imported.has(path.join(root, rel.replace(/\.ts$/, ''))),
      `${rel} is now tested: remove its exception`,
    );
  }
});
