// seasonHoldsAll (step 2.299, 2.282 look finding 7): a person given an award must hold a
// roster place on a team of the award's season (a binned team counts); another season's
// person is refused.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newTeam,
} from '../schema/schema.test-helper.ts';
import { seasonHoldsAll } from './season-holds-all.ts';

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

describe('seasonHoldsAll: people (2.299)', () => {
  it('answers yes for a person placed in the season, a binned team too, and no for another season’s', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const seasonId = await newSeason(pglite, L, league.defaultProgramId);
    const other = await newSeason(pglite, L, league.defaultProgramId);
    const team = await newTeam(pglite, L, seasonId, { name: 'Owls' });
    const binned = await newTeam(pglite, L, seasonId, { name: 'Gone' });
    const otherTeam = await newTeam(pglite, L, other, { name: 'Lions' });
    await pglite.query(`update teams set deleted_at = now() where id = $1`, [binned]);
    const here = await newPerson(pglite, L, { firstName: 'Amina', lastName: 'Here' });
    const inBin = await newPerson(pglite, L, { firstName: 'Bilal', lastName: 'Bin' });
    const elsewhere = await newPerson(pglite, L, { firstName: 'Dana', lastName: 'Else' });
    await newRosterEntry(pglite, L, team, here);
    await newRosterEntry(pglite, L, binned, inBin);
    await newRosterEntry(pglite, L, otherTeam, elsewhere);
    const ask = (personIds: string[]) =>
      withTransaction(db, { leagueId: L }, (scope) =>
        seasonHoldsAll(scope, seasonId, { roundIds: [], teamIds: [], personIds }),
      );
    expect(await ask([here, inBin, here])).toBe(true);
    expect(await ask([here, elsewhere])).toBe(false);
    expect(await ask([elsewhere])).toBe(false);
  });
});

describe('seasonHoldsAll: given by hand, nothing in the bin (2.305, fix round 1)', () => {
  it('refuses a binned team, a person in the bin, and a place only on a binned team', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const seasonId = await newSeason(pglite, L, league.defaultProgramId);
    const team = await newTeam(pglite, L, seasonId, { name: 'Owls' });
    const binned = await newTeam(pglite, L, seasonId, { name: 'Gone' });
    await pglite.query(`update teams set deleted_at = now() where id = $1`, [binned]);
    const here = await newPerson(pglite, L, { firstName: 'Amina', lastName: 'Here' });
    const onBinned = await newPerson(pglite, L, { firstName: 'Bilal', lastName: 'Bin' });
    const binnedPerson = await newPerson(pglite, L, { firstName: 'Cyra', lastName: 'Gone' });
    await newRosterEntry(pglite, L, team, here);
    await newRosterEntry(pglite, L, binned, onBinned);
    await newRosterEntry(pglite, L, team, binnedPerson);
    await pglite.query(`update people set deleted_at = now() where id = $1`, [binnedPerson]);
    const ask = (teamIds: string[], personIds: string[]) =>
      withTransaction(db, { leagueId: L }, (scope) =>
        seasonHoldsAll(scope, seasonId, { roundIds: [], teamIds, personIds, notBinned: true }),
      );
    expect(await ask([team], [here])).toBe(true);
    expect(await ask([binned], [])).toBe(false);
    expect(await ask([], [onBinned])).toBe(false);
    expect(await ask([], [binnedPerson])).toBe(false);
    // Without it (a transfer's awards), the bin still belongs to the season.
    const transfer = await withTransaction(db, { leagueId: L }, (scope) =>
      seasonHoldsAll(scope, seasonId, {
        roundIds: [],
        teamIds: [binned],
        personIds: [onBinned, binnedPerson],
      }),
    );
    expect(transfer).toBe(true);
  });
});
