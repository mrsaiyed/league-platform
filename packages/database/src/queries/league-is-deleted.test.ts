// leagueIsDeleted answers for the league in scope only: true once its owner deleted it,
// false for a league in use beside it.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, type MadeLeague } from '../schema/schema.test-helper.ts';
import { leagueIsDeleted } from './league-is-deleted.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deleted: MadeLeague;
let inUse: MadeLeague;
beforeAll(async () => {
  pglite = await freshSchema();
  deleted = await newLeague(pglite);
  inUse = await newLeague(pglite);
  await pglite.query('update leagues set deleted_at = now() where id = $1', [deleted.leagueId]);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const ask = (leagueId: string) =>
  withTransaction(db, { leagueId }, (scope) => leagueIsDeleted(scope));

describe('leagueIsDeleted', () => {
  it('is true for a deleted league', async () => {
    expect(await ask(deleted.leagueId)).toBe(true);
  });

  it('is false for a league in use', async () => {
    expect(await ask(inUse.leagueId)).toBe(false);
  });
});
