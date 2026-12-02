// No query but the one SQL helper reads `people.is_minor` or `people.birth_date` for an
// answer (R-28, record 080): whether someone is a child is selected as isMinorSql(), so
// the rule is applied wherever an answer can reach a visitor (the public roster, the
// statistics, the game page and the tracker, Privacy settings), and the date never leaves
// the database. The only other places that name those columns are listed below with the
// reason; a new one fails here until it goes through the helper or is added to the list
// in review. Wider since step 2.254 (row 24): the bodies of the migrations' functions,
// views and policies; a whole-row read of `people` (`selectAll`, `select *`, `people.*`,
// `returning *`, `returningAll()`, a row turned into JSON or gathered whole by an aggregate),
// which reads the columns without naming them; and the source outside this package, where
// only the log's list of private fields names them. The fix round added the forms the review
// wrote by hand: a function with an SQL-standard body (`begin atomic … end`, `return …`),
// `alter policy`, `create rule`, `returningAll()` and `json_agg(p)` / `array_agg(p)`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files that may name the columns, and why. */
const allowed = new Map<string, string>([
  ['queries/minor-by-age-sql.ts', 'the one rule, R-28 in SQL'],
  [
    'queries/person-summary.ts',
    'the private columns, selected only for a role holding people.read_sensitive (T-76): staff, never a visitor',
  ],
  ['queries/insert-person.ts', 'writes the fields a people command was given; returns an id only'],
  [
    'queries/update-person.ts',
    'writes the fields a people command was given; returns a version only',
  ],
  ['db/schema-types.ts', "the tables' types, generated from the migrations; no query"],
  [
    'queries/list-export-people.ts',
    "the export's people.csv (step 2.132): the birth date the admin already sees (S-142), and the child column only through isMinorSql",
  ],
  [
    'seed/two-leagues-seed.ts',
    "the isolation harness's made-up seed (T-65), moved out of a test helper so npm run check:real-database can run it (step 2.208); writes made-up people as the tables' owner, reads no answer for anyone, and is not in the package's index.ts (T-644)",
  ],
  [
    'seed/simulate-league.ts',
    "the simulated association's made-up seed (step 2.294, T-931): writes the planned players' child tick in one statement as the tables' owner, as two-leagues-seed.ts does; reads no answer for anyone (its check reads through isMinorSql), and is not in the package's index.ts",
  ],
  [
    'queries/purge-binned.ts',
    'asks whether a binned person kept for their history still holds anything to empty (T-527); returns counts only',
  ],
]);

/** Every TypeScript file of the package's source that is not a test or the seed's data. */
function sourceFiles(folder: string, kinds: RegExp = /\.ts$/): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full, kinds);
    // The seed's made-up people as plain data (seed-data.ts): written by the commands.
    const isSource =
      kinds.test(entry.name) &&
      entry.name !== 'seed-data.ts' &&
      !/\.test(-helper)?\.[a-z]+$/.test(entry.name);
    return isSource ? [full] : [];
  });
}

/** The code of a file without its comments, and without reading the helper's own answer. */
function codeOf(text: string): string {
  return (
    text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1')
      // Selecting the helper's answer under its usual name, and reading that name back.
      .replaceAll("isMinorSql().as('is_minor')", '')
      .replace(/\brow\.is_minor\b/g, '')
  );
}

const columns = /\b(is_minor|birth_date)\b/;

describe('only the one SQL helper reads whether a person is a child (R-28)', () => {
  it('finds the columns in no other source file', () => {
    const found = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((file) => !allowed.has(file))
      .filter((file) => columns.test(codeOf(readFileSync(path.join(src, file), 'utf8'))));
    expect(found).toEqual([]);
  });

  it('finds them where a query reads the column itself, so the scan would catch one', () => {
    expect(columns.test(codeOf(".select(['id', 'people.is_minor as is_minor'])"))).toBe(true);
    expect(columns.test(codeOf(".where('birth_date', '<', today)"))).toBe(true);
    expect(columns.test(codeOf("sql`people.is_minor`.as('minor')"))).toBe(true);
    // And not where the helper's answer is selected and read back, or in a comment.
    expect(columns.test(codeOf("isMinorSql().as('is_minor') // people.is_minor"))).toBe(false);
    expect(columns.test(codeOf('isMinor: row.is_minor,'))).toBe(false);
  });

  it('still lists only files that exist', () => {
    const files = new Set(
      sourceFiles(src).map((f) => path.relative(src, f).split(path.sep).join('/')),
    );
    expect([...allowed.keys()].filter((file) => !files.has(file))).toEqual([]);
  });
});

const repository = path.resolve(src, '../../..');
const migrationsFolder = path.join(repository, 'supabase/migrations');

/** The functions, views and policies in the migrations that may name the columns, and why. */
const allowedInMigrations = new Map<string, string>([
  [
    'public.check_person_birth_date',
    'the trigger that refuses a birth date after today: it answers nothing',
  ],
  [
    'public.create_own_profile',
    "writes the date an account gives on its own profile (profiles, not a league's people)",
  ],
  [
    'public.empty_person_in_place',
    "the erasure (T-527): empties the birth date and matches an import's text against it (T-532); answers only erased, already-erased or not-found",
  ],
]);

/**
 * What a migration makes that runs later: each function's body (dollar-quoted, or in the
 * SQL standard's `begin atomic … end` or `return …`), each view's, policy's (made or
 * altered) and rule's.
 */
function bodiesOf(text: string): { readonly name: string; readonly body: string }[] {
  const code = text.replace(/--.*$/gm, '');
  const made = [
    ...code.matchAll(
      /create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\([\s\S]*?(?:\$(\w*)\$([\s\S]*?)\$\2\$|\bbegin\s+atomic\b([\s\S]*?)\bend\s*;|\breturn\b([\s\S]*?);)/gi,
    ),
  ].map((m) => ({ name: m[1] ?? '', body: m[3] ?? m[4] ?? m[5] ?? '' }));
  const shown = [
    ...code.matchAll(
      /create\s+(?:or\s+replace\s+)?(?:materialized\s+)?view\s+([\w.]+)([\s\S]*?);/gi,
    ),
    ...code.matchAll(/(?:create|alter)\s+policy\s+([\w."]+)([\s\S]*?);/gi),
    ...code.matchAll(/create\s+(?:or\s+replace\s+)?rule\s+([\w."]+)([\s\S]*?);/gi),
  ].map((m) => ({ name: m[1] ?? '', body: m[2] ?? '' }));
  return [...made, ...shown];
}

const migrationBodies = () =>
  readdirSync(migrationsFolder)
    .filter((file) => file.endsWith('.sql'))
    .flatMap((file) =>
      bodiesOf(readFileSync(path.join(migrationsFolder, file), 'utf8')).map((b) => ({
        ...b,
        file,
      })),
    );

/** A read of the whole of a row, which reads the private columns without naming them. */
const wholeRow =
  /selectAll\(|returningAll\(|select\s+(distinct\s+)?\*|\b\w+\.\*|returning\s+\*|\bto_jsonb?\(|\brow_to_json\(|\b(?:json|jsonb|array)_agg\(\s*(?:distinct\s+)?\w+\s*(?:[),]|order\b)/i;
/** A mention of the people table, in TypeScript or in SQL. */
const peopleTable = /['"`]people\b|\b(from|join|update|into|public\.)\s*people\b/i;

/** The source outside this package that may name the columns, and why. */
const allowedOutside = new Map<string, string>([
  [
    'packages/core/src/modules/exports/ports.ts',
    "the export's column headings (step 2.132): it names the birth date column of people.csv, it reads no row",
  ],
  [
    'packages/observability/src/logging/redact.ts',
    "the log's list of private fields: it names them to take them out, it reads none",
  ],
]);

/** Each app's and package's own source, outside this package. */
function outsideFiles(): string[] {
  return ['apps', 'packages'].flatMap((group) =>
    readdirSync(path.join(repository, group), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(repository, group, entry.name, 'src'))
      .filter((folder) => folder !== src && existsSync(folder))
      .flatMap((folder) => sourceFiles(folder, /\.(ts|tsx|mts|js|mjs)$/)),
  );
}

describe('R-28 wider: the migrations, whole-row reads and the rest of the source (step 2.254)', () => {
  it("finds the columns in no migration's function, view or policy but those listed", () => {
    const bodies = migrationBodies();
    expect(bodies.length).toBeGreaterThan(50);
    const found = bodies
      .filter((b) => !allowedInMigrations.has(b.name) && columns.test(b.body))
      .map((b) => `${b.file} ${b.name}`);
    expect(found).toEqual([]);
    const names = new Set(bodies.map((b) => b.name));
    expect([...allowedInMigrations.keys()].filter((name) => !names.has(name))).toEqual([]);
  });

  it('reads no whole row of people, in a query or a migration', () => {
    const queries = sourceFiles(src)
      .filter((file) => {
        const code = codeOf(readFileSync(file, 'utf8'));
        return peopleTable.test(code) && wholeRow.test(code);
      })
      .map((file) => path.relative(src, file).split(path.sep).join('/'));
    expect(queries).toEqual([]);
    const sql = migrationBodies()
      .filter((b) => peopleTable.test(b.body) && wholeRow.test(b.body))
      .map((b) => `${b.file} ${b.name}`);
    expect(sql).toEqual([]);
  });

  it('finds the columns nowhere in the source outside this package but the log list', () => {
    const files = outsideFiles().map((file) =>
      path.relative(repository, file).split(path.sep).join('/'),
    );
    expect(files).toContain('apps/web/src/server/database-public-stats.ts');
    const found = files
      .filter((file) => !allowedOutside.has(file))
      .filter((file) => columns.test(codeOf(readFileSync(path.join(repository, file), 'utf8'))));
    expect(found).toEqual([]);
    expect([...allowedOutside.keys()].filter((file) => !files.includes(file))).toEqual([]);
  });

  it('would catch each kind, so the scans are not empty words', () => {
    const [fn, view, policy] = bodiesOf(`
      -- a comment naming is_minor is not code
      create or replace function public.leak(p uuid) returns boolean language sql as $$
        select is_minor from public.people where id = p
      $$;
      create view public.ages as select birth_date from public.people;
      create policy people_young on public.people using (is_minor);`);
    expect([fn?.name, view?.name, policy?.name]).toEqual([
      'public.leak',
      'public.ages',
      'people_young',
    ]);
    expect([fn, view, policy].every((b) => b !== undefined && columns.test(b.body))).toBe(true);
    // The forms the review wrote by hand (fix round): an SQL-standard function body, an
    // altered policy, a rule; each found by name with the column in its body.
    const more = bodiesOf(`
      create function public.atomic_leak(p uuid) returns boolean language sql
        begin atomic select is_minor from public.people where id = p; end;
      create function public.return_leak(p uuid) returns date language sql
        return (select birth_date from public.people where id = p);
      alter policy people_seen on public.people using (is_minor);
      create rule ages_rule as on select to public.ages do instead select birth_date from public.people;`);
    expect(more.map((b) => b.name)).toEqual([
      'public.atomic_leak',
      'public.return_leak',
      'people_seen',
      'ages_rule',
    ]);
    expect(more.every((b) => columns.test(b.body))).toBe(true);
    expect(bodiesOf('-- create view public.ages as select birth_date from people;')).toEqual([]);
    for (const read of [
      "selectFrom('people').selectAll()",
      'select * from people',
      'sql`select p.* from people as p`',
      'update people set first_name = $1 returning *',
      'select to_jsonb(people) from people',
      "updateTable('people').set({ first_name: 'A' }).returningAll()",
      'select json_agg(p) from people as p',
      'select jsonb_agg(p order by p.id) from people as p',
      'select array_agg(p) from people as p',
      'select row_to_json(p) from people as p',
    ]) {
      expect(peopleTable.test(read) && wholeRow.test(read), read).toBe(true);
    }
    expect(wholeRow.test("selectFrom('people').select(['id', 'first_name'])")).toBe(false);
    expect(wholeRow.test('select json_agg(p.first_name) from people as p')).toBe(false);
    expect(peopleTable.test("selectFrom('teams').selectAll()")).toBe(false);
  });
});
