// lockCourtsShared (T-780) holds the courts a publication names (venue and name) FOR
// SHARE, live ones of the scope's league only, in id order. The waiting itself is proven
// on the real PostgreSQL (tests/real-postgres); this proves the statement sent.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema } from '../schema/schema.test-helper.ts';
import { guardedRows, type GuardedRows } from '../db/lock-test-world.test-helper.ts';
import { lockCourtsShared } from './lock-courts-shared.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let a: GuardedRows;
let b: GuardedRows;
beforeAll(async () => {
  pglite = await freshSchema();
  a = await guardedRows(pglite);
  b = await guardedRows(pglite);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

describe('lockCourtsShared', () => {
  it("holds the named live courts FOR SHARE, in the scope's league, in id order", async () => {
    const query = vi.spyOn(pglite, 'query');
    try {
      const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
        lockCourtsShared(scope, [
          { venueId: a.venueId, court: a.courtName },
          { venueId: b.venueId, court: b.courtName },
        ]),
      );
      expect(held).toEqual([a.courtId]);
      const locks = query.mock.calls.filter(([sql]) => sql.includes('from "courts"'));
      expect(locks).toHaveLength(1);
      const [sql] = locks[0] ?? [''];
      expect(sql.toLowerCase()).toMatch(
        /^select "id" from "courts" where "league_id" = \$1 and "deleted_at" is null and \(.*\) order by "id" for share$/,
      );
    } finally {
      query.mockRestore();
    }
  });
  it('holds no court in the bin', async () => {
    await pglite.query('update courts set deleted_at = now() where id = $1', [a.courtId]);
    const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
      lockCourtsShared(scope, [{ venueId: a.venueId, court: a.courtName }]),
    );
    expect(held).toEqual([]);
  });
});
