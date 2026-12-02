// countLeaguesStartedToday and public.leagues_started_today (0052, step 2.289, T-923): the
// account set only; its own `leagues.create` entries with `startedBy: 'owner'` of the last 24
// hours, in any league, whoever owns that league now; nothing for a league our staff made,
// another person's starts, or an older start; refused with no account. The lock is proved
// on two real connections in tests/real-postgres/start-league-race.test.ts.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newAccount, newLeague } from '../schema/schema.test-helper.ts';
import { countLeaguesStartedToday } from './count-leagues-started-today.ts';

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

const count = (accountId: string, leagueId: string) =>
  withTransaction(db, { leagueId, accountId }, (scope) => countLeaguesStartedToday(scope));

/** An activity entry `leagues.create` in `leagueId` by `actor`, `hoursAgo` hours ago. */
async function entry(leagueId: string, actor: string, startedBy: string | null, hoursAgo = 1) {
  await pglite.query(
    `insert into activity_log (league_id, actor_account_id, action, target_type, target_id,
                               summary, details, at)
     values ($1, $2, 'leagues.create', 'league', $1, 'made', $3::jsonb,
             now() - make_interval(hours => $4::int))`,
    [leagueId, actor, JSON.stringify(startedBy === null ? {} : { startedBy }), hoursAgo],
  );
}

describe('countLeaguesStartedToday (0052)', () => {
  it("counts the account's own starts of the last day in every league, and nothing else", async () => {
    const me = await newAccount(pglite);
    const someone = await newAccount(pglite);
    const one = await newLeague(pglite);
    const two = await newLeague(pglite);
    const three = await newLeague(pglite);
    await entry(one.leagueId, me, 'owner');
    await entry(two.leagueId, me, 'owner', 2);
    await entry(three.leagueId, me, 'owner', 25);
    await entry(three.leagueId, me, null);
    await entry(three.leagueId, someone, 'owner');
    // Asked from a league none of them is in: the count crosses the league fence.
    const elsewhere = await newLeague(pglite);
    expect(await count(me, elsewhere.leagueId)).toBe(2);
    expect(await count(someone, elsewhere.leagueId)).toBe(1);
  });

  it('refuses a transaction with no account', async () => {
    const league = await newLeague(pglite);
    await expect(
      withTransaction(db, { leagueId: league.leagueId }, (scope) =>
        countLeaguesStartedToday(scope),
      ),
    ).rejects.toThrow('needs a transaction opened for an account');
  });
});
