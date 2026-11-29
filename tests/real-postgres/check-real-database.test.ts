// `npm run check:real-database` (step 2.208) on the throw-away PostgreSQL: every case
// passes, and each planted fault fails the cases that match it, by name, and no other.
// (a) the fence off on one table (its row-level security disabled by the tables' owner,
// put back whatever happens); (b) the pool's league setting made to last the whole
// connection, so it leaks into the next transaction. The known gaps are the shared list
// (T-642); a run as on a hosted database opens no owner and commits nothing (T-643); a
// local run removes all it committed.
import type { PostgresDriver } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { switchFence } from '../../packages/database/src/real-postgres/real-postgres.test-helper.ts';
import { runCases, type CheckTarget } from '../../scripts/check-real-database-cases.mjs';
import { knownGaps as gapList } from '../../scripts/check-real-database-gaps.mjs';
import { ca, ownerSession, server } from './server.ts';

const target: CheckTarget = {
  kind: 'local',
  place: 'the throw-away PostgreSQL',
  owner: { url: server.ownerUrl, ca },
  app: { url: server.appUrl, ca },
};

// Failing cases other than the known gaps seen exactly as today.
const failing = async (plant?: { leakingPool?: boolean }) =>
  (await runCases(plant === undefined ? { target } : { target, plant }))
    .filter((result) => !result.pass && result.knownGap !== true)
    .map((result) => result.name);

// Today's known gaps (T-642): the data audit's D-L8 and D-L1, until steps 2.230 and 2.231.
const knownGaps = gapList.map((gap) => gap.name);

/** What the owner sees of every league and account, to show a run left nothing. */
const census = async () =>
  (
    await owner.query(
      `select (select count(*)::int from public.leagues) as leagues,
         (select count(*)::int from public.accounts) as accounts,
         (select count(*)::int from public.people) as people`,
    )
  ).rows[0];

let owner: PostgresDriver;
beforeAll(async () => {
  owner = await ownerSession();
});
afterAll(() => owner.close());

describe('the database checks, as a script', () => {
  it('every case passes but the known gaps, as today; the run leaves nothing committed', async () => {
    const before = await census();
    const printed: string[] = [];
    const results = await runCases({ target, onResult: (result) => printed.push(result.name) });
    expect(await census()).toEqual(before);
    expect(printed).toEqual(results.map((result) => result.name));
    const failed = results.filter((result) => !result.pass);
    expect(failed.map((result) => result.name)).toEqual(knownGaps);
    expect(failed.every((result) => result.knownGap === true)).toBe(true);
    expect(knownGaps).toHaveLength(5);
    expect(results.at(-1)?.name).toBe('everything-this-run-committed-is-removed-at-the-end');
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
      ]);
    } finally {
      await switchFence(owner, 'teams', 'on');
    }
    expect(await failing()).toEqual([]);
  });

  it('with a pool that leaks its league setting, the carry-over case fails by name, and no other', async () => {
    expect(await failing({ leakingPool: true })).toEqual([
      '50-requests-through-a-pool-each-see-their-own-league-and-names',
      'no-league-carried-to-the-next-transaction-or-a-bare-query',
    ]);
  });

  it('as on a hosted database: the app login only, the hostedSafe cases only, nothing committed', async () => {
    const before = await census();
    const results = await runCases({ target: { kind: 'hosted', place: 'x', app: target.app } });
    expect(await census()).toEqual(before);
    const ran = results.filter((result) => result.notRun !== true);
    expect(ran.length).toBeGreaterThan(5);
    expect(ran.filter((result) => !result.pass).map((result) => result.name)).toEqual([]);
    for (const name of knownGaps)
      expect(results.find((result) => result.name === name)).toMatchObject({ notRun: true });
    expect(results.find((result) => result.name === 'fence-holds-on-teams')).toMatchObject({
      notRun: true,
    });
  });
});
