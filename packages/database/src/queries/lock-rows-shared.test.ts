// lockRowsShared (T-780) holds the rows an add points at FOR SHARE, live ones of the
// scope's league only, in id order. The waiting itself is proven on the real PostgreSQL
// (tests/real-postgres); this proves the statement sent and the rows it holds.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newPerson } from '../schema/schema.test-helper.ts';
import { guardedRows, type GuardedRows } from '../db/lock-test-world.test-helper.ts';
import { lockRowsShared } from './lock-rows-shared.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let a: GuardedRows;
let b: GuardedRows;
let binned: string;
beforeAll(async () => {
  pglite = await freshSchema();
  a = await guardedRows(pglite);
  b = await guardedRows(pglite);
  binned = await newPerson(pglite, a.leagueId);
  await pglite.query('update people set deleted_at = now() where id = $1', [binned]);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

describe('lockRowsShared', () => {
  for (const table of ['people', 'teams', 'divisions', 'venues', 'courts'] as const) {
    it(`holds live rows of ${table} FOR SHARE, in the scope's league, in id order`, async () => {
      const query = vi.spyOn(pglite, 'query');
      try {
        const id = {
          people: a.personId,
          teams: a.teamId,
          divisions: a.divisionId,
          venues: a.venueId,
          courts: a.courtId,
        }[table];
        const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
          lockRowsShared(scope, table, [id]),
        );
        expect(held).toEqual([id]);
        const locks = query.mock.calls.filter(([sql]) => sql.includes(`from "${table}"`));
        expect(locks).toHaveLength(1);
        const [sql, parameters] = locks[0] ?? [''];
        expect(sql.toLowerCase()).toMatch(
          new RegExp(
            `^select "id" from "${table}" where "league_id" = \\$1 and "id" in \\(\\$2\\) and "deleted_at" is null order by "id" for share$`,
          ),
        );
        expect(parameters).toEqual([a.leagueId, id]);
      } finally {
        query.mockRestore();
      }
    });
  }
  it('holds no row in the bin and none of another league', async () => {
    const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
      lockRowsShared(scope, 'people', [a.personId, binned, b.personId]),
    );
    expect(held).toEqual([a.personId]);
  });
  it('sends nothing for no ids', async () => {
    const query = vi.spyOn(pglite, 'query');
    try {
      const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
        lockRowsShared(scope, 'teams', []),
      );
      expect(held).toEqual([]);
      expect(query.mock.calls.filter(([sql]) => sql.includes('from "teams"'))).toHaveLength(0);
    } finally {
      query.mockRestore();
    }
  });
});
