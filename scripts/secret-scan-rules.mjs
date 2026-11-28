// The parts of scripts/secret-scan.mjs that can be tested by themselves
// (tests/secret-scan.test.mjs): what in the tracked files looks like a committed secret
// (T9 §3, step 2.99, T-537).
//
// A finding is one of the shapes below in a tracked text file, or a tracked `.env` file
// other than an example. The made-up values the tests already hold are allowed one by one
// in scripts/secret-scan-allow.json, each with its file, its exact text and a reason.
import path from 'node:path';

export const SHAPES = [
  { what: 'a private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g },
  { what: 'a Supabase secret key', re: /\bsb_secret_[0-9A-Za-z_-]{8,}/g },
  // Supabase's older service-role and anon keys are signed tokens of this shape.
  { what: 'a signed token (JWT)', re: /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/g },
  { what: 'a live Stripe key', re: /\b[rs]k_live_[0-9A-Za-z]{8,}/g },
  { what: 'an AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    what: 'an AWS secret access key',
    re: /\baws_secret_access_key\s*[:=]\s*['"]?[0-9A-Za-z/+]{40}\b/gi,
  },
];

/** Whether a tracked file is a `.env` file that may hold real settings. */
export function isEnvFile(file) {
  const name = path.posix.basename(file);
  if (!/^\.env(?:\.|$)/.test(name)) return false;
  return !/\.(?:example|sample|template)$/.test(name);
}

/** Whether these bytes are text worth reading (no NUL in the first 8000 bytes). */
export function isText(buffer) {
  return !buffer.subarray(0, 8000).includes(0);
}

/** The allow list, as git names it. */
export const ALLOW_FILE = 'scripts/secret-scan-allow.json';

/** The line number (from 1) of offset `at` in `text`. */
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

/**
 * Every finding in `files`, a list of { file, text } (text null for a file not read as
 * text), less those `allow` lets through: a list of { file, text, reason }. Returns
 * { findings, unusedAllows }: an allow entry that matched nothing is stale and is reported,
 * so the list stays short and true. The allow list itself holds each allowed text once more,
 * so there an allowed text passes and any other secret-shaped text does not.
 */
export function scanFiles(files, allow) {
  const findings = [];
  const used = new Set();
  for (const { file, text } of files) {
    if (isEnvFile(file)) {
      findings.push({ file, line: 1, what: 'a .env file', text: path.posix.basename(file) });
    }
    if (text === null) continue;
    for (const { what, re } of SHAPES) {
      for (const match of text.matchAll(re)) {
        const index = allow.findIndex((a) => a.file === file && a.text === match[0]);
        if (file === ALLOW_FILE && allow.some((a) => a.text === match[0])) continue;
        if (index >= 0) {
          used.add(index);
          continue;
        }
        findings.push({ file, line: lineOf(text, match.index), what, text: match[0] });
      }
    }
  }
  const unusedAllows = allow.filter((_, index) => !used.has(index));
  return { findings, unusedAllows };
}

/** The sentence for a finding. The text is cut, so a real secret is not printed whole. */
export function findingLine({ file, line, what, text }) {
  const shown = text.length > 12 ? `${text.slice(0, 12)}…` : text;
  if (what === 'a .env file')
    return `FAILED: ${file} is a .env file in the repository; settings files are never committed (only *.example files are). Remove it with git rm --cached and change every key it held.`;
  return `FAILED: ${file}:${line} has what looks like ${what} ("${shown}"). If it is real, remove it and change the key at its service at once; if it is made up for a test, add it to scripts/secret-scan-allow.json with a reason.`;
}

/** Checks the allow list's own form; returns sentences, [] when it is sound. */
export function allowProblems(allow) {
  if (!Array.isArray(allow)) return ['scripts/secret-scan-allow.json is not a list.'];
  return allow.flatMap((entry, index) =>
    ['file', 'text', 'reason'].every((key) => typeof entry?.[key] === 'string' && entry[key])
      ? []
      : [`Entry ${index + 1} of scripts/secret-scan-allow.json needs a file, a text and a reason.`],
  );
}
