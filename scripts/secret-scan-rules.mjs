// The parts of scripts/secret-scan.mjs that can be tested by themselves
// (tests/secret-scan.test.mjs): what in the tracked files looks like a committed secret
// (T9 §3, step 2.99, T-537).
//
// A finding is one of the shapes below in a tracked text file, or a tracked `.env` file
// other than an example. The made-up values the tests already hold are allowed one by one
// in scripts/secret-scan-allow.json, each with its file, its exact text and a reason.
import path from 'node:path';

/**
 * The secret settings the web app and the worker read (T-30): every upper-case setting name
 * with SECRET, _KEY, DATABASE_URL, PASSWORD or TOKEN in it (the search
 * tests/secret-scan.test.mjs runs over apps/web/src and apps/worker/src proves each is
 * caught), less the ones public by design, which are made to be seen.
 */
export const SETTING_NAME =
  /(?:(?:[A-Z][A-Z0-9_]*)?(?:SECRET|DATABASE_URL|PASSWORD|TOKEN)|[A-Z][A-Z0-9_]*_KEY)[A-Z0-9_]*/;
export const PUBLIC_SETTING_NAMES = ['TURNSTILE_SITE_KEY'];

const settingAssignment = new RegExp(
  // The name, maybe quoted (JSON), then `=` with or without a quote, or `:` with a quote, then
  // a value of 16 or more characters that is not a reference to another setting.
  `\\b(?!(?:${PUBLIC_SETTING_NAMES.join('|')})\\b)${SETTING_NAME.source}['"]?\\s*(?:=\\s*['"\`]?|:\\s*['"\`])` +
    // Not a reference (process.env…, $NAME), another setting's name, or an address (the
    // database-address shape judges those: one with no password in it holds no secret).
    `(?!process\\.|import\\.|env\\.|[a-z][a-z0-9+.-]*://|[A-Z][A-Z0-9_]*(?![^\\s'"\`,;(){}\\[\\]<>$]))` +
    `[^\\s'"\`,;(){}\\[\\]<>$]{16,}`,
  'g',
);

export const SHAPES = [
  // The whole key, its body and end line too, so an allow entry covers that one key only.
  {
    what: 'a private key',
    re: /-----BEGIN ([A-Z ]*)PRIVATE KEY( BLOCK)?-----(?:(?:(?!-----BEGIN )[\s\S]){0,10000}?-----END \1PRIVATE KEY\2-----)?/g,
  },
  { what: 'a Supabase secret key', re: /\bsb_secret_[0-9A-Za-z_-]{8,}/g },
  // Supabase's older service-role and anon keys are signed tokens of this shape.
  { what: 'a signed token (JWT)', re: /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/g },
  // A test key in the repository is a finding too, unless allowed.
  { what: 'a Stripe key', re: /\b[rs]k_(?:live|test)_[0-9A-Za-z]{8,}/g },
  { what: 'a Stripe webhook secret', re: /\bwhsec_[0-9A-Za-z+/=]{16,}/g },
  { what: 'a Resend key', re: /\bre_[0-9A-Za-z]{6,}_[0-9A-Za-z]{16,}/g },
  {
    what: 'a database address with a password',
    // A password written in, not one put in from a setting (`${secret}`) or a placeholder.
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis):\/\/[^\s:@/'"`]+:(?![$<[])[^\s@/'"`]+@/g,
  },
  { what: 'a GitHub token', re: /\b(?:gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,})/g },
  { what: 'a Google key', re: /\bAIza[0-9A-Za-z_-]{30,}/g },
  { what: 'a Slack token', re: /\bxox[bpas]-[0-9A-Za-z-]{10,}/g },
  { what: 'an AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    what: 'an AWS secret access key',
    re: /\baws_secret_access_key['"]?\s*[:=]\s*['"]?[0-9A-Za-z/+]{40}\b/gi,
  },
  { what: 'a secret setting with a value', re: settingAssignment },
];

/** Whether a tracked file is a settings file (`.env`, `.envrc`, `.env-*`, `*.env`) that may hold real settings. */
export function isEnvFile(file) {
  const name = path.posix.basename(file);
  if (!/^\.env(?:[.-]|rc$|$)/.test(name) && !/\.env$/.test(name)) return false;
  return !/(?:^|[.-])(?:example|sample|template)(?:[.-]|$)/.test(name);
}

/** The kinds of file that are binary by nature; any other file is read as text. */
export const BINARY_EXTENSIONS = ['png', 'jpg', 'jpeg', 'ico', 'woff', 'woff2', 'pdf', 'zip'];

/**
 * Whether a file is read as text: every file but a known binary kind, even one with a NUL
 * byte in it (a NUL before a key must not hide the key). With no name, the bytes decide.
 */
export function isText(buffer, file) {
  if (file !== undefined)
    return !BINARY_EXTENSIONS.includes(path.posix.extname(file).slice(1).toLowerCase());
  return !buffer.subarray(0, 8000).includes(0);
}

/**
 * The text as a program would see its strings: `\\uXXXX` and `\\xXX` escapes decoded and
 * strings joined with `+` (also over lines) put together, so a key split or escaped is
 * found too. Returns { text, at }, `at[i]` the offset in the original of character i.
 */
export function unescapeText(original) {
  let text = '';
  const at = [];
  let last = 0;
  const re = /\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|['"`]\s*\+\s*['"`]/g;
  for (const m of original.matchAll(re)) {
    for (let i = last; i < m.index; i++) at.push(i);
    text += original.slice(last, m.index);
    const hex = m[1] ?? m[2];
    if (hex) {
      text += String.fromCharCode(parseInt(hex, 16));
      at.push(m.index);
    }
    last = m.index + m[0].length;
  }
  for (let i = last; i < original.length; i++) at.push(i);
  text += original.slice(last);
  at.push(original.length);
  return { text, at };
}

/**
 * T-546: the lines each commit of a range added, from `git log -p -U0 --format=%x00%H`, as a
 * list of { commit, file, text, lines }: text is the file's added lines joined, lines[i] the
 * line number in that commit's file of the i-th added line. A known binary kind is left out.
 */
export function addedLines(log) {
  const out = [];
  for (const chunk of log.split('\0').filter(Boolean)) {
    const commit = chunk.slice(0, chunk.indexOf('\n') >>> 0).trim();
    let current = null;
    let next = 0;
    for (const line of chunk.split('\n').slice(1)) {
      if (line.startsWith('diff --git ')) current = null;
      else if (line.startsWith('+++ ')) {
        const name = line.slice(4).replace(/^b\//, '');
        current =
          name === '/dev/null' || !isText(Buffer.alloc(0), name)
            ? null
            : { commit, file: name, added: [], lines: [] };
        if (current) out.push(current);
      } else if (line.startsWith('@@')) {
        next = Number(/\+(\d+)/.exec(line)?.[1] ?? 0);
      } else if (current && line.startsWith('+')) {
        current.added.push(line.slice(1));
        current.lines.push(next++);
      }
    }
  }
  return out.map(({ commit, file, added, lines }) => ({
    commit,
    file,
    text: added.join('\n'),
    lines,
  }));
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
    const plain = unescapeText(text);
    for (const { what, re } of SHAPES) {
      for (const match of plain.text.matchAll(re)) {
        const index = allow.findIndex((a) => a.file === file && a.text === match[0]);
        if (
          file === ALLOW_FILE &&
          allow.some((a) => [a.text, JSON.stringify(a.text).slice(1, -1)].includes(match[0]))
        )
          continue;
        if (index >= 0) {
          used.add(index);
          continue;
        }
        findings.push({ file, line: lineOf(text, plain.at[match.index]), what, text: match[0] });
      }
    }
  }
  const unusedAllows = allow.filter((_, index) => !used.has(index));
  return { findings, unusedAllows };
}

/**
 * T-546: the findings in the lines a range of commits added (addedLines), each scanned by
 * itself, so a finding keeps its own commit and its line number in that commit's file
 * (null when that cannot be told). An allow entry is unused only if no commit used it.
 */
export function scanHistory(added, allow) {
  const findings = [];
  let unusedAllows = [...allow];
  for (const one of added) {
    const scanned = scanFiles([{ file: one.file, text: one.text }], allow);
    for (const finding of scanned.findings) {
      findings.push({ ...finding, commit: one.commit, line: one.lines[finding.line - 1] ?? null });
    }
    unusedAllows = unusedAllows.filter((entry) => scanned.unusedAllows.includes(entry));
  }
  return { findings, unusedAllows };
}

/** The sentence for a finding. The text is cut, so a real secret is not printed whole. */
export function findingLine({ file, line, what, text }) {
  const shown = text.length > 12 ? `${text.slice(0, 12)}…` : text;
  if (what === 'a .env file')
    return `FAILED: ${file} is a .env file in the repository; settings files are never committed (only *.example files are). Remove it with git rm --cached and change every key it held.`;
  const where = typeof line === 'number' ? `${file}:${line}` : `${file} (added in history)`;
  return `FAILED: ${where} has what looks like ${what} ("${shown}"). If it is real, remove it and change the key at its service at once; if it is made up for a test, add it to scripts/secret-scan-allow.json with a reason.`;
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
