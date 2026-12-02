// findLineageTeamIds (S-259, fix 5 of step 2.219): every other team of the lineage, in
// any season, the bin included, by id; nothing for a team of another league.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, newTeam, one } from '../schema/schema.test-helper.ts';
import { findLineageTeamIds } from './find-lineage-team-ids.ts';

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

describe('findLineageTeamIds', () => {
  it('lists every other team of the lineage, earlier, later and binned, by id', async () => {
    const league = await newLeague(pglite);
    const other = await newLeague(pglite);
    const L = league.leagueId;
    const season = () => newSeason(pglite, L, league.defaultProgramId);
    const current = await newTeam(pglite, L, await season());
    const { lineage_id: lineage } = await one<{ lineage_id: string }>(
      pglite,
      'select lineage_id from teams where id = $1',
      [current],
    );
    const inLineage = async () => newTeam(pglite, L, await season(), { lineageId: lineage });
    const earlier = await inLineage();
    const later = await inLineage();
    const binned = await inLineage();
    await pglite.query('update teams set deleted_at = now() where id = $1', [binned]);
    const elsewhere = await newTeam(pglite, L, await season());
    const ids = (leagueId: string, team: string) =>
      withTransaction(db, { leagueId }, (scope) => findLineageTeamIds(scope, team));

    expect(await ids(L, current)).toEqual([earlier, later, binned].sort());
    expect(await ids(L, binned)).toEqual([current, earlier, later].sort());
    expect(await ids(L, elsewhere)).toEqual([]);
    expect(await ids(other.leagueId, current)).toEqual([]);
  });
});
