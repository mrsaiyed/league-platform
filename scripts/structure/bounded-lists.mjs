// T8 §2 ("every list is paged and every input is capped") and T-150, step 2.216
// (T-907): a query that can return many rows says how many. In the query folders
// (`boundedListFolders` in config.mjs), every read that ends in `.execute(...)`
// (Kysely's many-rows call; `executeTakeFirst` reads one) must have one of:
// - a `.limit(...)` in its chain, or `limit` in its raw `sql` text (a page is a
//   limit with a start, so a paged read passes the same way);
// - a comment `// Bounded: <why>` on a line of the statement or in the comment lines
//   right above it,
//   saying what keeps it small ("one game's plays", "the league's teams");
// - its file in `boundedListReasons` in config.mjs with the reason, for a query a
//   lane cannot change today. A listed file that no longer needs its line fails too,
//   so the list only shrinks.
// Writes (`insertInto`, `updateTable`, `deleteFrom`, raw insert, update or delete)
// are skipped: what they return is what they changed. So is a raw `select` with
// no `from` (a lock call returns one row) and a transaction run. A raw template is
// found by its tag read past a type argument (`sql<Row>\`...\``). A `.execute(` of a
// query kept in a variable (`query.orderBy(...).execute()`) is judged with what the
// file assigns to that variable; one built elsewhere (a function's result) cannot be
// seen, so it fails unless it has a limit or a `// Bounded:` line. The failure points
// at the first line of the read.
import { violation } from './source.mjs';

export const rule = 'T-907';
export const title = 'every list query has a limit, a page or a written reason';

const reasonComment = /\/\/\s*Bounded:\s*\S.{7,}/;

/**
 * The statement a `.execute(` at `at` ends: scans back over the bracket-balanced
 * chain (in `bare`, strings and comments blanked) to the `;`, `,`, `=`, block end
 * `}`, or unmatched bracket before it. `templates` maps a template literal's last
 * character to where its tag starts, so a template (and the `${...}` in it) is stepped over whole.
 */
export function statementStart(bare, at, templates = new Map()) {
  let depth = 0;
  for (let k = at - 1; k >= 0; k--) {
    const c = bare[k];
    if (templates.has(k)) k = templates.get(k);
    else if (c === '}' && depth === 0) return k + 1;
    else if (c === ')' || c === ']' || c === '}') depth++;
    else if (c === '(' || c === '[' || c === '{') {
      if (depth === 0) return k + 1;
      depth--;
    } else if (depth === 0 && (c === ';' || c === ',')) return k + 1;
    else if (depth === 0 && c === '=' && bare[k + 1] !== '>' && !'=!<>'.includes(bare[k - 1]))
      return k + 1;
  }
  return 0;
}

const writes = /\.(?:insertInto|updateTable|deleteFrom|mergeInto)\s*\(/;
const limits = /\.limit\s*\(/;

/**
 * Every value assigned in `code` to the variable `name` (`const name = ...;`,
 * `name = ...;`), as one text: a query kept in a variable is judged by how it was built.
 */
function assignedTo(code, name) {
  const at = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\s*(?::[^=;]*)?=(?![=>])`, 'g');
  const parts = [];
  for (const match of code.matchAll(at)) {
    const from = match.index + match[0].length;
    const end = code.indexOf(';', from);
    parts.push(code.slice(from, end < 0 ? code.length : end));
  }
  return parts.join('\n');
}

/**
 * What the statement from `start` to `end` is: `'list'` (reads many rows, no limit),
 * `'unknown'` (executes a query this check cannot see built: a function's result or a
 * parameter), or `null` (bounded, a write, a lock call or a transaction).
 */
function judge(file, start, end) {
  const { code, literals } = file.lexed;
  const text = code.slice(start, end);
  // A raw statement: `sql\`...\`.execute(tx)`, judged by its own text.
  const rawStatement = literals.find(
    (lit) =>
      lit.kind === 'template' &&
      lit.tag === 'sql' &&
      lit.tagStart >= start &&
      lit.start < end &&
      /^[\s(]*(?:await\s+)?[\s(]*$/.test(code.slice(start, lit.tagStart)),
  );
  if (rawStatement) {
    const value = rawStatement.value;
    // A write, even one that reads back with `returning`, returns only the rows it changed.
    if (/^\s*(?:insert|update|delete)\b/i.test(value)) return null;
    if (/\blimit\b/i.test(value)) return null;
    // Selects from a table. `select pg_advisory_xact_lock(...)` with no table is one row,
    // and `savepoint ...` reads nothing.
    return /^\s*(?:select|with)\b[\s\S]*\bfrom\b/i.test(value) ? 'list' : null;
  }
  // A query-builder chain (raw fragments in it, like `orderBy(sql\`...\`)`, say nothing).
  if (writes.test(text)) return null;
  // A limit or a page anywhere in the chain bounds it.
  if (limits.test(text)) return null;
  if (/\.selectFrom\s*\(/.test(text)) return 'list';
  // A transaction or connection run is not a list.
  if (/\.(?:transaction|connection)\s*\(\s*\)/.test(text)) return null;
  // `query.orderBy(...).execute()`: judged with what was assigned to `query` in the file.
  const head = /^[\s(]*(?:await\s+)?[\s(]*([A-Za-z_$][\w$]*)(?=[\s.]|$)/.exec(text)?.[1];
  const built = head === undefined ? '' : assignedTo(code, head);
  if (writes.test(built)) return null;
  if (limits.test(built)) return null;
  if (/\.selectFrom\s*\(/.test(built)) return 'list';
  return 'unknown';
}

const advice =
  'Add a limit, a page, or a written reason "// Bounded: ..." on the line above (a lock of ' +
  'rows named by id: "// Bounded: lock of the named rows") (T8 §2, T-907).';

export function check(repo) {
  const { boundedListFolders, boundedListReasons } = repo.config;
  const out = [];
  const flaggedFiles = new Set();
  for (const file of repo.files) {
    if (!/\.ts$/.test(file.rel) || /\.test\.ts$|\.test-helper\.ts$/.test(file.rel)) continue;
    if (!boundedListFolders.some((folder) => file.rel.startsWith(folder))) continue;
    const { bare, literals } = file.lexed;
    const templates = new Map(
      literals.filter((lit) => lit.kind === 'template').map((lit) => [lit.end - 1, lit.tagStart]),
    );
    const lines = file.text.split('\n');
    for (const match of bare.matchAll(/\.execute\s*\(/g)) {
      const start = statementStart(bare, match.index, templates);
      const kind = judge(file, start, match.index);
      if (!kind) continue;
      const first = file.lineAt(start);
      const last = file.lineAt(match.index);
      // The statement's own lines, and the comment lines right above it.
      let top = first - 1;
      while (top > 0 && /^\s*\/\//.test(lines[top - 1])) top--;
      const said = lines.slice(top, last).some((l) => reasonComment.test(l));
      if (said) continue;
      flaggedFiles.add(file.rel);
      if (boundedListReasons[file.rel]) continue;
      // Point at the start of the read, not at its `.execute(`.
      const at = start + (bare.slice(start, match.index).search(/\S/) || 0);
      out.push(
        violation(
          rule,
          file,
          at,
          (kind === 'list'
            ? 'reads a list with no limit. '
            : 'executes a query built elsewhere, so this check cannot tell what it reads. ') +
            advice,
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
