// The committed-secret scan of every change (T9 §3, step 2.99, T-537): reads every file git
// tracks and fails on anything shaped like a secret (scripts/secret-scan-rules.mjs), less the
// made-up test values allowed in scripts/secret-scan-allow.json.
//
//   node scripts/secret-scan.mjs
//
// It only reads; it prints at most the first twelve characters of what it finds.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allowProblems, findingLine, isText, scanFiles } from './secret-scan-rules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allow = JSON.parse(
  fs.readFileSync(path.join(root, 'scripts/secret-scan-allow.json'), 'utf8'),
);
const problems = allowProblems(allow);
if (problems.length) {
  for (const line of problems) console.log(`FAILED: ${line}`);
  process.exit(1);
}

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const files = tracked.map((file) => {
  let buffer;
  try {
    buffer = fs.readFileSync(path.join(root, file));
  } catch {
    return { file, text: null }; // Deleted in the working tree, not yet in git.
  }
  return { file, text: isText(buffer, file) ? buffer.toString('utf8') : null };
});

const { findings, unusedAllows } = scanFiles(files, allow);
for (const finding of findings) console.log(findingLine(finding));
for (const entry of unusedAllows) {
  console.log(
    `FAILED: scripts/secret-scan-allow.json allows "${entry.text.slice(0, 12)}…" in ${entry.file}, which is no longer there; remove the entry.`,
  );
}
if (findings.length || unusedAllows.length) {
  console.log('The committed-secret scan failed: see the FAILED lines above.');
  process.exitCode = 1;
} else {
  console.log(`Passed: no secret-shaped text in the ${tracked.length} tracked files.`);
}
