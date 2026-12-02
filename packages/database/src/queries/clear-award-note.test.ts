// clearAwardNote (step 2.299, 2.282 second look finding 5): the clear raises the row's
// version and updated_at, as a rename does, so a later form's version check sees it.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { clearAwardNote } from './clear-award-note.ts';

let pglite: PGlite;
let db: DatabaseHandle;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

async function noteIn(L: string, seasonId: string, note: string): Promise<string> {
  const type = await one<{ id: string }>(
    pglite,
    `insert into award_types (league_id, name) values ($1, 'Kept') returning id`,
    [L],
  );
  const award = await one<{ id: string }>(
    pglite,
    `insert into awards (league_id, season_id, award_type_id, note) values ($1, $2, $3, $4) returning id`,
    [L, seasonId, type.id, note],
  );
  return award.id;
}

describe('clearAwardNote (2.299)', () => {
  it('empties the note and raises version and updated_at', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const seasonId = await newSeason(pglite, L, league.defaultProgramId);
    const awardId = await noteIn(L, seasonId, 'Made-up Name C');
    await pglite.query(`update awards set updated_at = now() - interval '1 day' where id = $1`, [
      awardId,
    ]);
    const before = await one<{ version: number; updated_at: Date }>(
      pglite,
      `select version, updated_at from awards where id = $1`,
      [awardId],
    );
    const cleared = await withTransaction(db, { leagueId: L }, (scope) =>
      clearAwardNote(scope, awardId),
    );
    expect(cleared).toBe(true);
    const after = await one<{ version: number; updated_at: Date; note: string | null }>(
      pglite,
      `select version, updated_at, note from awards where id = $1`,
      [awardId],
    );
    expect(after.note).toBeNull();
    expect(after.version).toBe(before.version + 1);
    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
  });
});
