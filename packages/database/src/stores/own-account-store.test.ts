// ownAccountStore (step 2.133 part 2): each method one transaction for the account only.
// R-22's cases (a profile another guardian manages stays, a roster's person is emptied in
// place) are erase_account's, tested in queries/erase-account.test.ts.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { accountForSignIn, isSignInAccountDeleted } from '../queries/account-for-sign-in.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  freshSchema,
  handLeagueTo,
  newAccount,
  newLeague,
  one,
} from '../schema/schema.test-helper.ts';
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
  await handLeagueTo(pglite, made.leagueId, ownerId);
  await pglite.query(
    `update leagues set name = $3,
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

  it.each([
    ['archived', "update leagues set status = 'archived' where id = $1"],
    ['a draft', "update leagues set status = 'draft' where id = $1"],
    [
      'deleted, then restored',
      `update leagues set deleted_at = now() - interval '2 days', deleted_by_account_id = owner_account_id
       where id = $1`,
      'update leagues set deleted_at = null, deleted_by_account_id = null where id = $1',
    ],
  ])('a league of its own %s refuses it, naming it (L5)', async (_, ...changes) => {
    const store = ownAccountStore(db);
    const me = await newAccount(pglite);
    const league = await leagueOf(me, 'Its League');
    for (const change of changes) await pglite.query(change, [league.leagueId]);
    expect(await store.erase(me)).toEqual({ kind: 'owns-a-league', leagues: [league] });
    expect(
      (await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [me]))
        .email,
    ).not.toContain('erased');
  });
});

/** An account with a sign-in user, and a profile it alone manages on a roster in each league. */
async function personIn(leagueIds: readonly string[]) {
  const me = await newAccount(pglite);
  const signInId = crypto.randomUUID();
  await pglite.query('insert into sign_in.users (user_id) values ($1)', [signInId]);
  await pglite.query('update accounts set sign_in_id = $2 where id = $1', [me, signInId]);
  const profile = await one<{ id: string }>(
    pglite,
    "insert into profiles (first_name, last_name) values ('Made', 'Up') returning id",
  );
  await pglite.query(
    "insert into profile_access (account_id, profile_id, relation) values ($1, $2, 'self')",
    [me, profile.id],
  );
  for (const leagueId of leagueIds) {
    await pglite.query(
      "insert into people (league_id, first_name, last_name, profile_id) values ($1, 'Made', 'Up', $2)",
      [leagueId, profile.id],
    );
  }
  return { me, signInId };
}

const removals = async (userId: string) =>
  (
    await pglite.query<Record<string, unknown>>(
      'select * from sign_in.users_to_remove where user_id = $1',
      [userId],
    )
  ).rows;

describe('the erasure queues the sign-in user and the pages (T-695, T-696)', () => {
  it('one row, the user id only and no address, committed with the erasure', async () => {
    const { me, signInId } = await personIn([]);
    const address = (
      await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [me])
    ).email;
    expect(await ownAccountStore(db).erase(me)).toEqual({ kind: 'erased', endedRestore: [] });
    const rows = await removals(signInId);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      'attempts',
      'created_at',
      'id',
      'last_error',
      'run_after',
      'user_id',
    ]);
    expect(JSON.stringify(rows)).not.toContain(address);
  });

  it('a refused erasure queues nothing', async () => {
    const { me, signInId } = await personIn([]);
    await leagueOf(me, 'Still Mine');
    expect((await ownAccountStore(db).erase(me)).kind).toBe('owns-a-league');
    expect(await removals(signInId)).toEqual([]);
  });

  it('the worker claims it, is told again later on each failure (120 s doubling), and removed ends it', async () => {
    const { me, signInId } = await personIn([]);
    await ownAccountStore(db).erase(me);
    const claim = async () =>
      (
        await pglite.query<{ removal_id: string; user_id: string; attempt: number }>(
          'select * from public.claim_sign_in_removals(100, 300)',
        )
      ).rows.filter((row) => row.user_id === signInId);
    const settle = (id: string, removed: boolean) =>
      pglite.query('select public.settle_sign_in_removal($1, $2, $3)', [id, removed, 'timed_out']);
    const waitSeconds = async () =>
      (
        await one<{ s: number }>(
          pglite,
          'select round(extract(epoch from run_after - now()))::int as s from sign_in.users_to_remove where user_id = $1',
          [signInId],
        )
      ).s;
    const [first] = await claim();
    expect(first?.attempt).toBe(1);
    expect(await claim()).toEqual([]);
    await settle(first?.removal_id ?? '', false);
    expect(await waitSeconds()).toBe(120);
    await pglite.query('update sign_in.users_to_remove set run_after = now() where user_id = $1', [
      signInId,
    ]);
    const [second] = await claim();
    expect(second?.attempt).toBe(2);
    await settle(second?.removal_id ?? '', false);
    expect(await waitSeconds()).toBe(240);
    expect((await removals(signInId))[0]?.last_error).toBe('timed_out');
    await pglite.query('update sign_in.users_to_remove set run_after = now() where user_id = $1', [
      signInId,
    ]);
    const [third] = await claim();
    await settle(third?.removal_id ?? '', true);
    expect(await removals(signInId)).toEqual([]);
  });

  const claimOf = async (userId: string) =>
    (
      await pglite.query<{ removal_id: string; user_id: string; attempt: number; linked: boolean }>(
        'select * from public.claim_sign_in_removals(100, 300)',
      )
    ).rows.filter((row) => row.user_id === userId);
  const dueNow = (userId: string) =>
    pglite.query('update sign_in.users_to_remove set run_after = now() where user_id = $1', [
      userId,
    ]);

  it('the old password while the removal waits makes no account: refused as deleted (T-699)', async () => {
    const { me, signInId } = await personIn([]);
    const address = (
      await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [me])
    ).email;
    await ownAccountStore(db).erase(me);
    const signedIn = withTransaction(db, {}, (scope) => accountForSignIn(scope, signInId, address));
    const refusal: unknown = await signedIn.then(
      () => 'made an account',
      (error: unknown) => error,
    );
    expect(isSignInAccountDeleted(refusal)).toBe(true);
    const { n } = await one<{ n: number }>(
      pglite,
      'select count(*)::int as n from accounts where lower(email) = lower($1) or sign_in_id = $2',
      [address, signInId],
    );
    expect(n).toBe(0);
    // Once removed, the user is no longer refused as deleted (the service has no such user).
    await pglite.query('delete from sign_in.users_to_remove where user_id = $1', [signInId]);
    const again: unknown = await withTransaction(db, {}, (scope) =>
      accountForSignIn(scope, signInId, address),
    ).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(isSignInAccountDeleted(again)).toBe(false);
  });

  it('the claim says whether a live account is still linked to the user (T-699)', async () => {
    const { me, signInId } = await personIn([]);
    await ownAccountStore(db).erase(me);
    const [first] = await claimOf(signInId);
    expect(first?.linked).toBe(false);
    await pglite.query(
      "insert into accounts (email, sign_in_id) values ('linked@example.test', $1)",
      [signInId],
    );
    await dueNow(signInId);
    const [second] = await claimOf(signInId);
    expect(second?.linked).toBe(true);
  });

  it('the wait stops growing at 2400 s: the 40th attempt settles without an error (T-700)', async () => {
    const { me, signInId } = await personIn([]);
    await ownAccountStore(db).erase(me);
    await pglite.query(
      'update sign_in.users_to_remove set attempts = 39, run_after = now() where user_id = $1',
      [signInId],
    );
    const [fortieth] = await claimOf(signInId);
    expect(fortieth?.attempt).toBe(40);
    await pglite.query('select public.settle_sign_in_removal($1, false, $2)', [
      fortieth?.removal_id ?? '',
      'timed_out',
    ]);
    const { s: wait } = await one<{ s: number }>(
      pglite,
      'select round(extract(epoch from run_after - now()))::int as s from sign_in.users_to_remove where user_id = $1',
      [signInId],
    );
    expect(wait).toBe(2400);
  });

  it('counts the removals waiting, due or not (T-702)', async () => {
    const before = (
      await one<{ n: number }>(pglite, 'select public.sign_in_removals_waiting() as n')
    ).n;
    const { me } = await personIn([]);
    await ownAccountStore(db).erase(me);
    const after = (
      await one<{ n: number }>(pglite, 'select public.sign_in_removals_waiting() as n')
    ).n;
    expect(after).toBe(before + 1);
  });

  it('a league-wide cache.clear for every league the person appeared in, and no other', async () => {
    const [a, b, other] = [
      await newLeague(pglite),
      await newLeague(pglite),
      await newLeague(pglite),
    ];
    const { me } = await personIn([a.leagueId, b.leagueId]);
    const clears = async () =>
      (
        await pglite.query<{ league_id: string; ids: unknown }>(
          "select league_id, ids from jobs where type = 'cache.clear' and league_id = any($1) order by league_id",
          [[a.leagueId, b.leagueId, other.leagueId]],
        )
      ).rows;
    expect(await clears()).toEqual([]);
    await ownAccountStore(db).erase(me);
    expect(await clears()).toEqual(
      [a.leagueId, b.leagueId].sort().map((league_id) => ({ league_id, ids: {} })),
    );
  });
});
