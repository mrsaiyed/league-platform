// setLineageRosterVisibility (S-259, fix 5 of step 2.219): one value on every team of the
// lineage, the team itself, earlier, later and binned, each changed row a version on;
// another lineage and another league untouched.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, newTeam, one } from '../schema/schema.test-helper.ts';
import { setLineageRosterVisibility } from './set-lineage-roster-visibility.ts';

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

describe('setLineageRosterVisibility', () => {
  it('saves the value on every team of the lineage, the bin included', async () => {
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
    const earlier = await newTeam(pglite, L, await season(), { lineageId: lineage });
    const binned = await newTeam(pglite, L, await season(), { lineageId: lineage });
    await pglite.query('update teams set deleted_at = now() where id = $1', [binned]);
    const elsewhere = await newTeam(pglite, L, await season());
    const save = (leagueId: string, team: string, value: string) =>
      withTransaction(db, { leagueId }, (scope) => setLineageRosterVisibility(scope, team, value));
    const rows = async () =>
      (
        await pglite.query<{ id: string; roster_visibility: string; version: number }>(
          'select id, roster_visibility, version from teams where league_id = $1 order by id',
          [L],
        )
      ).rows.map((r) => [r.id, r.roster_visibility, r.version]);
    const before = await rows();

    expect(await save(other.leagueId, current, 'staff')).toEqual([]);
    expect(await rows()).toEqual(before);
    expect(await save(L, earlier, 'staff')).toEqual([current, earlier, binned].sort());
    const after = new Map((await rows()).map(([id, value]) => [id, value]));
    expect([current, earlier, binned].map((id) => after.get(id))).toEqual([
      'staff',
      'staff',
      'staff',
    ]);
    expect(after.get(elsewhere)).toBe('shown');
    // Only rows that differ change.
    await pglite.query("update teams set roster_visibility = 'shown' where id = $1", [binned]);
    expect(await save(L, current, 'staff')).toEqual([binned]);
    expect(await save(L, binned, 'shown')).toEqual([current, earlier, binned].sort());
  });
});
