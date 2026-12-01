// Every schema our migrations make is one the restore brings back (step 2.257, T-698).
// Migration 0040 made `worker_watch` and nobody added it to `ourSchemas`: only the restore
// rehearsal on a real PostgreSQL noticed, and GitHub does not run that suite. This reads
// the migrations themselves, without a database, and fails naming each schema the restore
// list leaves out; and it checks that the page's dump command names the same schemas.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ourSchemas } from '../scripts/rehearse-restore-rules.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrations = path.join(root, 'supabase', 'migrations');
const page = path.join(root, 'docs', 'operations', 'restore-the-database.md');

/** The schemas a migration's text makes, by name (`create schema [if not exists] name`). */
function schemasMadeBy(sql) {
  const withoutComments = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const made = /\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?"?([a-z_][a-z0-9_]*)"?/gi;
  return [...withoutComments.matchAll(made)].map((m) => m[1].toLowerCase());
}

/** Every schema the migrations make, with the file that makes it. */
function schemasOfTheMigrations() {
  return fs
    .readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .flatMap((file) =>
      schemasMadeBy(fs.readFileSync(path.join(migrations, file), 'utf8')).map((schema) => ({
        schema,
        file,
      })),
    );
}

describe('the schemas the restore brings back', () => {
  it('reads the schemas a migration makes, and not those in a comment', () => {
    assert.deepEqual(
      schemasMadeBy(
        'create schema a_one;\nCREATE SCHEMA IF NOT EXISTS two authorization x;\n-- create schema three;',
      ),
      ['a_one', 'two'],
    );
  });

  it('names in ourSchemas every schema a migration makes', () => {
    const found = schemasOfTheMigrations();
    // The reading itself works: the first migration's schema and 0040's are found.
    assert.ok(found.some((f) => f.schema === 'migration_log'));
    assert.ok(found.some((f) => f.schema === 'worker_watch'));
    const missing = found.filter((f) => !ourSchemas.includes(f.schema));
    assert.deepEqual(
      missing.map((f) => `${f.schema} (made by ${f.file})`),
      [],
      'a schema a migration makes is missing from ourSchemas in scripts/rehearse-restore-rules.mjs and from step 2 of docs/operations/restore-the-database.md',
    );
  });

  it("the page's dump command names exactly ourSchemas", () => {
    const text = fs.readFileSync(page, 'utf8');
    const dump = text.match(
      /pg_dump [^`]*?--file "\$HOME\/srleagues-backups\/restore-YYYY-MM-DD\.dump"[^`]*?```/,
    );
    assert.ok(dump, 'the dump command of our data is on the page');
    const named = [...dump[0].matchAll(/--schema ([a-z_][a-z0-9_]*)/g)].map((m) => m[1]);
    assert.deepEqual(named, ourSchemas);
  });

  // Step 2.63 fix A: a dump holds real people's data, so every file the page writes or reads
  // is in a folder outside the project, and git ignores dumps as a second guard.
  it('writes every dump, list and certificate outside the project, and git ignores dumps', () => {
    const text = fs.readFileSync(page, 'utf8');
    // The commands only: the text inside the page's code blocks.
    const code = [...text.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n');
    const files = [
      ...code.matchAll(/(?:--file|PGSSLROOTCERT=|--use-list|> ) *("?)([^\s"]+)\1/g),
    ].map((m) => m[2]);
    assert.ok(files.length >= 8, `the page's files: ${files.join(', ')}`);
    for (const file of files) assert.match(file, /^\$HOME\/srleagues-backups\//, file);
    for (const named of text.matchAll(/(\S*)(restore|accounts|damaged)-YYYY-MM-DD\.dump"/g)) {
      assert.match(named[1] ?? '', /srleagues-backups\/$/, named[0]);
    }
    const ignored = fs.readFileSync(new URL('../.gitignore', import.meta.url), 'utf8').split('\n');
    assert.ok(ignored.includes('*.dump') && ignored.includes('restore.list'));
  });
});
