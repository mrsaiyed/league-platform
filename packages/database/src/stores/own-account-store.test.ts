// ownAccountStore (step 2.133 part 2): each method one transaction for the account only.
// R-22's cases (a profile another guardian manages stays, a roster's person is emptied in
// place) are erase_account's, tested in queries/erase-account.test.ts.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema, newAccount, newLeague, one } from '../schema/schema.test-helper.ts';
import { ownAccountStore } from './own-account-store.ts';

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

async function leagueOf(ownerId: string, name: string, deletedDaysAgo?: number) {
  const made = await newLeague(pglite);
  await pglite.query(
    `update leagues set owner_account_id = $2, name = $3,
       deleted_at = case when $4::int is null then null else now() - make_interval(days => $4::int) end,
       deleted_by_account_id = case when $4::int is null then null else $2::uuid end
     where id = $1`,
    [made.leagueId, ownerId, name, deletedDaysAgo ?? null],
  );
  const { slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    made.leagueId,
  ]);
  return { leagueId: made.leagueId, slug, name };
}

describe('ownAccountStore (step 2.133 part 2)', () => {
  it('refuses while a league is not deleted, naming it, and changes nothing', async () => {
    const store = ownAccountStore(db);
    const me = await newAccount(pglite);
    const running = await leagueOf(me, 'Running League');
    const gone = await leagueOf(me, 'Gone League', 2);
    expect(await store.ownedLeagues(me)).toEqual({ running: [running], restorable: [gone] });
    expect(await store.erase(me)).toEqual({ kind: 'owns-a-league', leagues: [running] });
    expect(await store.ownedLeagues(me)).toEqual({ running: [running], restorable: [gone] });
  });

  it("erases, naming the deleted league whose 30 days it ended, and leaves another account's", async () => {
    const store = ownAccountStore(db);
    const me = await newAccount(pglite);
    const other = await newAccount(pglite);
    const gone = await leagueOf(me, 'My Gone League', 2);
    const theirs = await leagueOf(other, 'Their Gone League', 2);
    expect(await store.erase(me)).toEqual({ kind: 'erased', endedRestore: [gone] });
    expect(await store.ownedLeagues(me)).toEqual({ running: [], restorable: [] });
    expect(await store.ownedLeagues(other)).toEqual({ running: [], restorable: [theirs] });
    const row = await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [
      me,
    ]);
    expect(row.email).toBe(`${me}@erased.invalid`);
  });
});
