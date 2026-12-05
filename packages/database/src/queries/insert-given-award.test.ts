// insertGivenAward (step 2.305, fix round 1): a new award goes after the last one there,
// not at the count, so one removed never leaves two awards sharing an order.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, newTeam } from '../schema/schema.test-helper.ts';
import { insertGivenAward } from './insert-given-award.ts';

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

describe('insertGivenAward: its order (2.305, fix round 1)', () => {
  it('gives A, B, removes A, gives C: C comes after B', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const seasonId = await newSeason(pglite, L, league.defaultProgramId);
    const teams = [
      await newTeam(pglite, L, seasonId, { name: 'Owls' }),
      await newTeam(pglite, L, seasonId, { name: 'Hawks' }),
      await newTeam(pglite, L, seasonId, { name: 'Lions' }),
    ];
    const type = await pglite.query<{ id: string }>(
      `insert into award_types (league_id, name, cadence) values ($1, 'Champions', 'season')
       returning id`,
      [L],
    );
    const awardTypeId = type.rows[0]?.id ?? '';
    const give = (teamId: string) =>
      withTransaction(db, { leagueId: L }, (scope) =>
        insertGivenAward(scope, { seasonId, awardTypeId, roundId: null, personId: null, teamId }),
      );
    const a = await give(teams[0] ?? '');
    const b = await give(teams[1] ?? '');
    await pglite.query(`update awards set removed_at = now() where id = $1`, [a]);
    const c = await give(teams[2] ?? '');
    const order = await pglite.query<{ id: string; sort_order: number }>(
      `select id, sort_order from awards where id = any($1) order by sort_order, id`,
      [[b, c]],
    );
    expect(order.rows.map((row) => row.id)).toEqual([b, c]);
    expect(order.rows[0]?.sort_order).toBeLessThan(order.rows[1]?.sort_order ?? -1);
  });
});
