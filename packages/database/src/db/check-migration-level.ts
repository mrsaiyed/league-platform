// Step 2.211 (T-48, T-49, T-156, T-582): whether the database holds every change this
// copy of the code was shipped with, asked once at start by the website and the worker,
// before anything else of the database. The database's side is the one number
// public.newest_migration() gives the app's login (0038; the migration log itself stays
// closed to it); this side is the newest numbered file in the supabase/migrations folder
// shipped beside the code (the image copies it, platform.Dockerfile), read at start, so a
// new migration needs no change here. A database behind is refused: the first request that
// needs a new table would fail. Level or ahead starts: an older version going back on a
// newer database (T-156) is what two-step changes are for (T-49).
import { sql } from 'kysely';
import { defaultMigrationsFolder, loadMigrations } from '../migrations/index.ts';
import { kyselyOf, type DatabaseHandle } from './database-handle.ts';

/** The migration that made public.newest_migration(): a database without it holds less. */
const madeByMigration = 38;

/** The release procedure a refusal points to. */
export const releaseProcedure = 'docs/operations/releasing-and-going-back.md';

export type MigrationLevel =
  | { readonly state: 'level' | 'ahead'; readonly held: number; readonly shipped: number }
  | {
      readonly state: 'behind';
      /** null: the database is older than 0038 and cannot say (at least `missing`). */
      readonly held: number | null;
      readonly shipped: number;
      readonly missing: number;
    }
  /** The shipped folder cannot be read or is out of order: a broken copy of the code. */
  | { readonly state: 'unshipped'; readonly reason: string };

/** The number of the newest file in `folder`, or why it cannot be read. */
export async function newestShippedMigration(
  folder: string = defaultMigrationsFolder,
): Promise<number | { readonly reason: string }> {
  const loaded = await loadMigrations(folder);
  if (!loaded.ok) return { reason: loaded.error.message };
  return loaded.value.at(-1)?.version ?? 0;
}

const codeOf = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

/**
 * The database's newest change against the shipped folder's. Asked as app_user, as every
 * request is. A failure other than a database older than 0038 is thrown, for the caller to
 * tell by its kind (connectCauseOf).
 */
export async function checkMigrationLevel(
  db: DatabaseHandle,
  folder: string = defaultMigrationsFolder,
): Promise<MigrationLevel> {
  const shipped = await newestShippedMigration(folder);
  if (typeof shipped !== 'number') return { state: 'unshipped', reason: shipped.reason };
  let held: number | null;
  try {
    held = await kyselyOf(db)
      .transaction()
      .execute(async (trx) => {
        await sql`set local role app_user`.execute(trx);
        const { rows } = await sql<{
          newest: number;
        }>`select public.newest_migration() as newest`.execute(trx);
        return Number(rows[0]?.newest ?? 0);
      });
  } catch (error) {
    // 42883: no such function, so the database is older than the file that made it.
    if (codeOf(error) !== '42883') throw error;
    held = null;
  }
  if (held === null) {
    return { state: 'behind', held, shipped, missing: Math.max(1, shipped - madeByMigration + 1) };
  }
  if (held < shipped) return { state: 'behind', held, shipped, missing: shipped - held };
  return { state: held === shipped ? 'level' : 'ahead', held, shipped };
}

const four = (version: number) => String(version).padStart(4, '0');

/**
 * The one sentence a program refuses to start with, or null when it may start.
 * `again` is how it ends: "start the app again" or "start the worker again".
 */
export function migrationLevelRefusal(level: MigrationLevel, again: string): string | null {
  if (level.state === 'unshipped') {
    return `the supabase/migrations folder shipped with this version cannot be read (${level.reason}); deploy a whole copy of the release, then ${again}.`;
  }
  if (level.state !== 'behind') return null;
  const changes = level.missing === 1 ? 'change' : 'changes';
  const holds =
    level.held === null
      ? `at least ${level.missing} database ${changes} missing: it is older than migration ${four(madeByMigration)}`
      : `${level.missing} database ${changes} missing: it holds migration ${four(level.held)}`;
  return `the database is behind this version, with ${holds} and this version needs ${four(level.shipped)}; apply the migrations first, as ${releaseProcedure} says, then ${again}.`;
}
