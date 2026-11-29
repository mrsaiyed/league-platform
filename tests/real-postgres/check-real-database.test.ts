// `npm run check:real-database` (step 2.208) on the throw-away PostgreSQL: every case
// passes, and each planted fault fails the cases that match it, by name, and no other.
// (a) the fence off on one table (its row-level security disabled by the tables' owner,
// put back whatever happens); (b) the pool's league setting made to last the whole
// connection, so it leaks into the next transaction.
import type { PostgresDriver } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { switchFence } from '../../packages/database/src/real-postgres/real-postgres.test-helper.ts';
import { runCases, type CheckTarget } from '../../scripts/check-real-database-cases.mjs';
import { committedCases } from '../../scripts/check-real-database-committed-cases.mjs';
import { ca, ownerSession, server } from './server.ts';

const target: CheckTarget = {
  kind: 'local',
  place: 'the throw-away PostgreSQL',
  owner: { url: server.ownerUrl, ca },
  app: { url: server.appUrl, ca },
};

const failing = async (plant?: { leakingPool?: boolean }) =>
  (await runCases(plant === undefined ? { target } : { target, plant }))
    .filter((result) => !result.pass)
    .map((result) => result.name);

// Today's known gaps (step 2.208, builder 2): the data audit's D-L8 and D-L1, which fail by
// name until steps 2.230 and 2.231 close them. Each of those steps takes its names out.
const knownGaps = committedCases.flatMap((one) => (one.gap === undefined ? [] : [one.name]));

let owner: PostgresDriver;
beforeAll(async () => {
  owner = await ownerSession();
});
afterAll(() => owner.close());

describe('the database checks, as a script', () => {
  it('every case passes but the known gaps, the fence of every league table among them', async () => {
    const results = await runCases({ target });
    const failed = results.filter((result) => !result.pass);
    expect(failed.map((result) => result.name)).toEqual(knownGaps);
    expect(failed.every((result) => typeof result.gap === 'string')).toBe(true);
    expect(knownGaps).toHaveLength(5);
    const names = results.map((result) => result.name);
    for (const table of ['leagues', 'teams', 'people', 'sites', 'site_releases'])
      expect(names).toContain(`fence-holds-on-${table}`);
    expect(names).toContain('no-league-carried-to-the-next-transaction-or-a-bare-query');
  });

  it('with the fence off on teams, the cases that read teams fail by name, and no other', async () => {
    await switchFence(owner, 'teams', 'off');
    try {
      expect(await failing()).toEqual([
        'no-league-set-reads-no-row-of-any-league-table',
        'fence-holds-on-teams',
        'insert-naming-another-league-refused',
        ...knownGaps,
      ]);
    } finally {
      await switchFence(owner, 'teams', 'on');
    }
    expect(await failing()).toEqual(knownGaps);
  });

  it('with a pool that leaks its league setting, the carry-over case fails by name, and no other', async () => {
    expect(await failing({ leakingPool: true })).toEqual([
      'no-league-carried-to-the-next-transaction-or-a-bare-query',
      ...knownGaps,
    ]);
  });
});
