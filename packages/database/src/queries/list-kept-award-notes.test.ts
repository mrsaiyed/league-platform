// listKeptAwardNotes (step 2.299, 2.282 second look finding 2): a kept name in a season in
// the bin is listed, said so, so an admin can still take it away.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { listKeptAwardNotes } from './list-kept-award-notes.ts';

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

describe('listKeptAwardNotes (2.299)', () => {
  it('lists a binned season’s kept name and says its season is in the bin', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const kept = await newSeason(pglite, L, league.defaultProgramId);
    const binned = await newSeason(pglite, L, league.defaultProgramId);
    const shownId = await noteIn(L, kept, 'Made-up Name A');
    const binnedId = await noteIn(L, binned, 'Made-up Name B');
    await pglite.query(`update seasons set deleted_at = now() where id = $1`, [binned]);
    const notes = await withTransaction(db, { leagueId: L }, (scope) => listKeptAwardNotes(scope));
    expect(notes.map((n) => [n.awardId, n.seasonInBin]).sort()).toEqual(
      [
        [shownId, false],
        [binnedId, true],
      ].sort(),
    );
  });
});
