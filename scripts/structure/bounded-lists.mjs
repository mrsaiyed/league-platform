// T8 §2 ("every list is paged and every input is capped") and T-150, step 2.216
// (T-907): a query that can return many rows says how many. In the query folders
// (`boundedListFolders` in config.mjs), every read that ends in `.execute(...)`
// (Kysely's many-rows call; `executeTakeFirst` reads one) must have one of:
// - a `.limit(...)` in its chain, or `limit` in its raw `sql` text (a page is a
//   limit with a start, so a paged read passes the same way);
// - a comment `// Bounded: <why>` on a line of the statement or the line above it,
//   saying what keeps it small ("one game's plays", "the league's teams");
// - its file in `boundedListReasons` in config.mjs with the reason, for a query a
//   lane cannot change today. A listed file that no longer needs its line fails too,
//   so the list only shrinks.
// Writes (`insertInto`, `updateTable`, `deleteFrom`, raw insert, update or delete)
// are skipped: what they return is what they changed. So is a raw `select` with
// no `from` (a lock call returns one row).
import { violation } from './source.mjs';

export const rule = 'T-907';
export const title = 'every list query has a limit, a page or a written reason';

const reasonComment = /\/\/\s*Bounded:\s*\S.{7,}/;

/**
 * The statement a `.execute(` at `at` ends: scans back over the bracket-balanced
 * chain (in `bare`, strings and comments blanked) to the `;`, `,`, `=`, `return`,
 * `await` or unmatched bracket before it.
 */
export function statementStart(bare, at) {
  let depth = 0;
  for (let k = at - 1; k >= 0; k--) {
    const c = bare[k];
    if (c === ')' || c === ']' || c === '}') depth++;
    else if (c === '(' || c === '[' || c === '{') {
      if (depth === 0) return k + 1;
      depth--;
    } else if (depth === 0 && (c === ';' || c === ',')) return k + 1;
    else if (depth === 0 && c === '=' && bare[k + 1] !== '>' && !'=!<>'.includes(bare[k - 1]))
      return k + 1;
  }
  return 0;
}

/** Whether the statement from `start` to `end` reads a list and has no limit. */
function unbounded(file, start, end) {
  const { code, literals } = file.lexed;
  const text = code.slice(start, end);
  const raw = literals.filter(
    (lit) => lit.kind === 'template' && lit.tag === 'sql' && lit.start >= start && lit.end <= end,
  );
  // A write, even one that reads back with `returning`, returns only the rows it changed.
  if (/\.(?:insertInto|updateTable|deleteFrom|mergeInto)\s*\(/.test(text)) return false;
  if (raw.some((lit) => /^\s*(?:insert|update|delete)\b/i.test(lit.value))) return false;
  const reads = /\.selectFrom\s*\(/.test(text);
  // Raw text that selects from a table; `select pg_advisory_xact_lock(...)` is one row.
  const rawReads = raw.some((lit) => /^\s*(?:select|with)\b[\s\S]*\bfrom\b/i.test(lit.value));
  if (!reads && !rawReads) return false;
  if (/\.limit\s*\(/.test(text)) return false;
  if (raw.some((lit) => /\blimit\b/i.test(lit.value))) return false;
  return true;
}

export function check(repo) {
  const { boundedListFolders, boundedListReasons } = repo.config;
  const out = [];
  const flaggedFiles = new Set();
  for (const file of repo.files) {
    if (!/\.ts$/.test(file.rel) || /\.test\.ts$|\.test-helper\.ts$/.test(file.rel)) continue;
    if (!boundedListFolders.some((folder) => file.rel.startsWith(folder))) continue;
    const { bare } = file.lexed;
    const lines = file.text.split('\n');
    for (const match of bare.matchAll(/\.execute\s*\(/g)) {
      const start = statementStart(bare, match.index);
      if (!unbounded(file, start, match.index)) continue;
      const first = file.lineAt(start);
      const last = file.lineAt(match.index);
      const said = lines.slice(Math.max(0, first - 2), last).some((l) => reasonComment.test(l));
      if (said) continue;
      flaggedFiles.add(file.rel);
      if (boundedListReasons[file.rel]) continue;
      out.push(
        violation(
          rule,
          file,
          match.index,
          'reads a list with no limit. Add .limit(...) or a page, or write why it stays small ' +
            'in a comment "// Bounded: ..." on the line above (T8 §2, T-907).',
        ),
      );
    }
  }
  const present = new Set(repo.files.map((file) => file.rel));
  for (const rel of Object.keys(boundedListReasons)) {
    // A file not here is not judged (a planted repository has none of them); the real
    // repository's test checks every listed file exists.
    if (flaggedFiles.has(rel) || !present.has(rel)) continue;
    out.push({
      rule,
      file: rel,
      line: 1,
      message:
        'is in boundedListReasons (scripts/structure/config.mjs) but has no list without a ' +
        'limit any more. Take its line out of the list.',
    });
  }
  return out;
}
