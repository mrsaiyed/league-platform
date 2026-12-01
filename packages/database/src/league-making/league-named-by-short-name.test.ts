import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgliteDriver, type MigrationDriver } from '../migrations/index.ts';
import { freshSchema, newLeague } from '../schema/schema.test-helper.ts';
import { leagueNamedByShortName } from './league-named-by-short-name.ts';

let pglite: PGlite;
let login: MigrationDriver;
beforeAll(async () => {
  pglite = await freshSchema();
  login = pgliteDriver(pglite);
});
afterAll(async () => {
  await pglite.close();
});

describe('the league a hosted run names before its question', () => {
  it('gives the name and state of the league with that short name', async () => {
    const made = await newLeague(pglite, 'named-league');
    const status = (
      await pglite.query<{ status: string }>('select status from leagues where id = $1', [
        made.leagueId,
      ])
    ).rows[0]!.status;
    expect(await leagueNamedByShortName(login, 'named-league')).toEqual({
      name: 'Made-up League',
      status,
    });
  });

  it('finds nothing for a short name no league holds, or a deleted league', async () => {
    expect(await leagueNamedByShortName(login, 'no-such-league')).toBeUndefined();
    const gone = await newLeague(pglite, 'gone-league');
    await pglite.query('update leagues set deleted_at = now() where id = $1', [gone.leagueId]);
    expect(await leagueNamedByShortName(login, 'gone-league')).toBeUndefined();
  });
});
