// lockRowToBin (T-780) holds the one row a remove puts in the bin FOR NO KEY UPDATE,
// filtered by the scope's league. PGlite has one connection, so the waiting itself is
// proven on the real PostgreSQL (tests/real-postgres); this proves the statement sent.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema } from '../schema/schema.test-helper.ts';
import { guardedRows, type GuardedRows } from '../db/lock-test-world.test-helper.ts';
import { lockRowToBin, type GuardedTable } from './lock-row-to-bin.ts';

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

const idOf = (rows: GuardedRows, table: GuardedTable): string =>
  ({
    people: rows.personId,
    teams: rows.teamId,
    divisions: rows.divisionId,
    venues: rows.venueId,
    courts: rows.courtId,
  })[table];

describe('lockRowToBin', () => {
  for (const table of ['people', 'teams', 'divisions', 'venues', 'courts'] as const) {
    it(`holds one row of ${table} FOR NO KEY UPDATE, in the scope's league`, async () => {
      const query = vi.spyOn(pglite, 'query');
      try {
        const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
          lockRowToBin(scope, table, idOf(a, table)),
        );
        expect(held).toBe(true);
        const locks = query.mock.calls.filter(([sql]) => sql.includes(`from "${table}"`));
        expect(locks).toHaveLength(1);
        const [sql, parameters] = locks[0] ?? [''];
        expect(sql.toLowerCase()).toMatch(
          new RegExp(
            `^select "id" from "${table}" where "league_id" = \\$1 and "id" = \\$2 for no key update$`,
          ),
        );
        expect(parameters).toEqual([a.leagueId, idOf(a, table)]);
      } finally {
        query.mockRestore();
      }
    });
    it(`holds nothing of ${table} in another league`, async () => {
      const held = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
        lockRowToBin(scope, table, idOf(b, table)),
      );
      expect(held).toBe(false);
    });
  }
});
