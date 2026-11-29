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
import { addedLines, allowProblems, findingLine, isText, scanFiles } from './secret-scan-rules.mjs';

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

const { findings, unusedAllows: unusedInTree } = scanFiles(files, allow);
for (const finding of findings) console.log(findingLine(finding));

// T-546: every line added by the commits being checked, from where this branch left
// origin/main to HEAD, so a secret added and removed again in a later commit is found too:
// the fast-forward to main would carry that commit into the history.
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
let base;
try {
  base = git('merge-base', 'origin/main', 'HEAD').trim();
} catch {
  console.log(
    'FAILED: origin/main could not be found, so the lines added by this branch were not read. Fetch it (in CI: checkout with fetch-depth 0).',
  );
  process.exit(1);
}
const added = addedLines(
  git(
    'log',
    '-p',
    '-U0',
    '--no-color',
    '--no-ext-diff',
    '--no-renames',
    '--format=%x00%H',
    `${base}..HEAD`,
  ),
);
const history = scanFiles(
  added.map(({ commit, file, text }) => ({ file, text, commit })),
  allow,
);
const historyFindings = history.findings.map((finding) => {
  const one = added.find((a) => a.file === finding.file && a.text.includes(finding.text));
  return { ...finding, one };
});
for (const { one, ...finding } of historyFindings) {
  const line = one ? one.lines[finding.line - 1] : finding.line;
  console.log(
    `${findingLine({ ...finding, line })} It was added by commit ${one?.commit.slice(0, 10) ?? '?'}: removing it in a later commit is not enough, the commit itself must not reach main.`,
  );
}
const unusedAllows = unusedInTree.filter((entry) => history.unusedAllows.includes(entry));
for (const entry of unusedAllows) {
  console.log(
    `FAILED: scripts/secret-scan-allow.json allows "${entry.text.slice(0, 12)}…" in ${entry.file}, which is no longer there; remove the entry.`,
  );
}
if (findings.length || historyFindings.length || unusedAllows.length) {
  console.log('The committed-secret scan failed: see the FAILED lines above.');
  process.exitCode = 1;
} else {
  console.log(
    `Passed: no secret-shaped text in the ${tracked.length} tracked files or the lines added by ${git('rev-list', '--count', `${base}..HEAD`).trim()} commits since origin/main.`,
  );
}
