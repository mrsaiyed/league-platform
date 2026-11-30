// listMyOwnedLeagues and the owner rule of 0041 (step 2.133 part 2, O-11, S-150, T-693):
// the account set only, every league it owns that is not deleted and every deleted one
// whose 30 days are still running; an erased account never becomes an owner.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  handLeagueTo,
  newAccount,
  newLeague,
  one,
} from '../schema/schema.test-helper.ts';
import { eraseAccount } from './erase-account.ts';
import { listMyOwnedLeagues } from './list-my-owned-leagues.ts';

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

const owned = (accountId: string) =>
  withTransaction(db, { accountId }, (scope) => listMyOwnedLeagues(scope));
const erase = (accountId: string) =>
  withTransaction(db, { accountId }, (scope) => eraseAccount(scope));

/** A league owned by `ownerId`, renamed so the list's names can be told apart. */
async function leagueOf(ownerId: string, name: string, deletedDaysAgo?: number) {
  const made = await newLeague(pglite);
  await handLeagueTo(pglite, made.leagueId, ownerId);
  await pglite.query(
    `update leagues set name = $3,
       deleted_at = case when $4::int is null then null else now() - make_interval(days => $4::int) end,
       deleted_by_account_id = case when $4::int is null then null else $2::uuid end
     where id = $1`,
    [made.leagueId, ownerId, name, deletedDaysAgo ?? null],
  );
  return made.leagueId;
}

const ownerOf = async (leagueId: string) =>
  (
    await one<{ owner: string }>(
      pglite,
      'select owner_account_id as owner from leagues where id = $1',
      [leagueId],
    )
  ).owner;

describe('listMyOwnedLeagues (step 2.133 part 2)', () => {
  it('lists the leagues it owns that are not deleted, and the deleted ones still restorable', async () => {
    const me = await newAccount(pglite);
    const live = await leagueOf(me, 'B Live League');
    const recent = await leagueOf(me, 'A Deleted League', 3);
    await leagueOf(me, 'C Long Gone League', 31);
    expect(await owned(me)).toEqual([
      { leagueId: recent, slug: expect.any(String), name: 'A Deleted League', deleted: true },
      { leagueId: live, slug: expect.any(String), name: 'B Live League', deleted: false },
    ]);
  });

  it("never lists another account's leagues, nor a league it only helps run", async () => {
    const me = await newAccount(pglite);
    const other = await newAccount(pglite);
    const theirs = await leagueOf(other, 'Their League');
    await pglite.query(
      `insert into role_grants (league_id, account_id, role, scope_type) values ($1, $2, 'admin', 'league')`,
      [theirs, me],
    );
    expect(await owned(me)).toEqual([]);
    expect((await owned(other)).map((row) => row.leagueId)).toEqual([theirs]);
  });

  it('answers nothing with no account set', async () => {
    const me = await newAccount(pglite);
    await leagueOf(me, 'Nobody League');
    expect(await withTransaction(db, {}, (scope) => listMyOwnedLeagues(scope))).toEqual([]);
  });
});

describe('an erased account never becomes an owner (T-693)', () => {
  it('a hand-over that came first: the erasure refuses and the league names it', async () => {
    const me = await newAccount(pglite);
    const handed = await leagueOf(await newAccount(pglite), 'Handed League');
    await handLeagueTo(pglite, handed, me);
    expect(await erase(me)).toBe('owns-a-league');
    expect(await owned(me)).toEqual([
      { leagueId: handed, slug: expect.any(String), name: 'Handed League', deleted: false },
    ]);
  });

  it('an erasure that came first: handing a league to the erased account is refused', async () => {
    const me = await newAccount(pglite);
    const giver = await newAccount(pglite);
    const league = await leagueOf(giver, 'Kept League');
    expect(await erase(me)).toBe('erased');
    // Named by an open offer as an admin, so only 0041's rule is left to refuse it.
    await expect(handLeagueTo(pglite, league, me)).rejects.toThrow(
      /an erased account cannot own a league/,
    );
    expect(await ownerOf(league)).toBe(giver);
    // Another change of the league is not stopped by the rule.
    await pglite.query("update leagues set name = 'Kept League 2' where id = $1", [league]);
    expect(await ownerOf(league)).toBe(giver);
  });
});
