// findLineageRosterVisibility (S-259, T-892, fix 3 of step 2.219): the roster setting of
// the newest team of a team's lineage, by its season's start whatever its status, not in
// the bin; undefined for a team of another league.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, newTeam, one } from '../schema/schema.test-helper.ts';
import { findLineageRosterVisibility } from './find-lineage-roster-visibility.ts';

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

describe('findLineageRosterVisibility', () => {
  it('answers staff when any team of the lineage says so, any season, the bin included (fix 5)', async () => {
    const league = await newLeague(pglite);
    const other = await newLeague(pglite);
    const L = league.leagueId;
    const season = async (startsOn: string, status: string) => {
      const id = await newSeason(pglite, L, league.defaultProgramId);
      await pglite.query('update seasons set starts_on = $2, status = $3 where id = $1', [
        id,
        startsOn,
        status,
      ]);
      return id;
    };
    const first = await newTeam(pglite, L, await season('2025-09-01', 'completed'));
    const { lineage_id: lineage } = await one<{ lineage_id: string }>(
      pglite,
      'select lineage_id from teams where id = $1',
      [first],
    );
    const second = await newTeam(pglite, L, await season('2026-09-01', 'completed'), {
      lineageId: lineage,
    });
    const third = await newTeam(pglite, L, await season('2027-09-01', 'draft'), {
      lineageId: lineage,
    });
    const set = (team: string, value: string) =>
      pglite.query('update teams set roster_visibility = $1 where id = $2', [value, team]);
    const find = (leagueId: string, team: string) =>
      withTransaction(db, { leagueId }, (scope) => findLineageRosterVisibility(scope, team));

    expect(await find(L, first)).toBe('shown');
    // A middle season's team says staff: every row of the lineage answers staff, whatever
    // the order of the seasons (no newest team decides).
    await set(second, 'staff');
    expect(await find(L, first)).toBe('staff');
    expect(await find(L, third)).toBe('staff');
    // Its season's start moved after the others': no change.
    await pglite.query(
      "update seasons set starts_on = '2099-01-01' where id = (select season_id from teams where id = $1)",
      [second],
    );
    expect(await find(L, first)).toBe('staff');
    // In the bin, it still says staff.
    await pglite.query('update teams set deleted_at = now() where id = $1', [second]);
    expect(await find(L, first)).toBe('staff');
    await set(second, 'shown');
    expect(await find(L, first)).toBe('shown');
    // A team of another lineage is its own lineage.
    const alone = await newTeam(pglite, L, await season('2026-09-01', 'active'));
    await set(alone, 'staff');
    expect(await find(L, first)).toBe('shown');
    expect(await find(L, alone)).toBe('staff');
    // Another league reads nothing of this one.
    expect(await find(other.leagueId, first)).toBeUndefined();
  });
});
