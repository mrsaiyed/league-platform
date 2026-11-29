// Step 2.211 (T-48, T-156, T-582): the database's newest change against the shipped
// folder's, on PGlite with every migration applied, and what the app's login may learn.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema } from '../schema/schema.test-helper.ts';
import {
  checkMigrationLevel,
  migrationLevelRefusal,
  newestShippedMigration,
  releaseProcedure,
} from './check-migration-level.ts';
import { madeUpShippedFolder, type ShippedFolder } from '../migrations/index.ts';
import { createDatabase } from './create-database.ts';
import type { DatabaseHandle } from './database-handle.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let ahead: ShippedFolder;
let behind: ShippedFolder;
let newest: number;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  ahead = await madeUpShippedFolder('ahead');
  behind = await madeUpShippedFolder('behind');
  const shipped = await newestShippedMigration();
  if (typeof shipped !== 'number') throw new Error(shipped.reason);
  newest = shipped;
});
afterAll(async () => {
  await db.close();
  await ahead.remove();
  await behind.remove();
});

const again = 'start the app again';

describe('checkMigrationLevel (step 2.211)', () => {
  it('is level with the shipped folder once every migration is applied, and lets it start', async () => {
    const level = await checkMigrationLevel(db);
    expect(level).toEqual({ state: 'level', held: newest, shipped: newest });
    expect(migrationLevelRefusal(level, again)).toBeNull();
  });

  it('refuses a database one change behind in one sentence naming the count and the procedure', async () => {
    const level = await checkMigrationLevel(db, ahead.folder);
    expect(level).toEqual({ state: 'behind', held: newest, shipped: newest + 1, missing: 1 });
    const said = migrationLevelRefusal(level, again);
    expect(said).toBe(
      `the database is behind this version, with 1 database change missing: it holds migration ${String(newest).padStart(4, '0')} and this version needs ${String(newest + 1).padStart(4, '0')}; apply the migrations first, as ${releaseProcedure} says, then start the app again.`,
    );
    expect(said?.split('. ')).toHaveLength(1);
  });

  it('lets a database one change ahead start (an older version going back, T-156)', async () => {
    const level = await checkMigrationLevel(db, behind.folder);
    expect(level).toEqual({ state: 'ahead', held: newest, shipped: newest - 1 });
    expect(migrationLevelRefusal(level, again)).toBeNull();
  });

  it('counts several missing, and a database older than 0038 as at least that many', () => {
    expect(
      migrationLevelRefusal({ state: 'behind', held: 40, shipped: 43, missing: 3 }, again),
    ).toContain('with 3 database changes missing: it holds migration 0040');
    expect(
      migrationLevelRefusal({ state: 'behind', held: null, shipped: 39, missing: 2 }, again),
    ).toContain('with at least 2 database changes missing: it is older than migration 0038');
  });

  it('says a shipped folder that cannot be read is a broken copy, never starts on it', async () => {
    const level = await checkMigrationLevel(db, `${ahead.folder}-gone`);
    expect(level.state).toBe('unshipped');
    expect(migrationLevelRefusal(level, again)).toMatch(/^the supabase\/migrations folder/);
  });

  it('gives the app’s login the newest number only: the log itself stays closed to it', async () => {
    await pglite.exec('begin; set local role app_user');
    try {
      const { rows } = await pglite.query<{ newest: number }>(
        'select public.newest_migration() as newest',
      );
      expect(rows).toEqual([{ newest }]);
      await expect(pglite.query('select * from migration_log.applied')).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await pglite.exec('rollback');
    }
    const { rows } = await pglite.query<{ result: string; args: string; definer: boolean }>(
      `select pg_get_function_result(p.oid) as result,
         pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as definer
       from pg_proc p where p.oid = 'public.newest_migration()'::regprocedure`,
    );
    expect(rows).toEqual([{ result: 'integer', args: '', definer: true }]);
  });

  it('reads a database without the function (older than 0038) as behind', async () => {
    await pglite.exec('begin; drop function public.newest_migration()');
    try {
      const level = await checkMigrationLevel(db);
      expect(level).toEqual({
        state: 'behind',
        held: null,
        shipped: newest,
        missing: newest - 37,
      });
    } finally {
      await pglite.exec('rollback');
    }
  });
});
