// "Delete my account" against a change of a league's owner to that account, on two real
// connections (step 2.133 part 2, T-693). PGlite has one session, so only here can the
// two meet. The erasure runs as the web server runs it (the own-account store and
// erase_account through app_login); the change of owner is a plain update of the league's
// row as the tables' owner, as an accepted hand-over (O-7, 0042) makes it: to a league-wide
// admin the open offer names, the same update clearing the offer. Both orders, each proving
// the other side waited on a row (a run one after the other fails "did not race"):
// - the erasure first: the change of owner waits for its commit, then is refused by
//   0041's trigger (check_violation), and the league keeps its owner;
// - the change of owner first: the erasure waits for its commit, then refuses
//   ('owns-a-league') naming the league, and the account is left as it was.
import {
  eraseAccount,
  ownAccountStore,
  withTransaction,
  type PostgresDriver,
} from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(2);
let owner: PostgresDriver;
let handing: PostgresDriver;
let league: string;
let leagueOwner: string;

beforeAll(async () => {
  league = await makeMadeUpLeague(`own-${fresh()}`);
  owner = await ownerSession();
  handing = await ownerSession();
  leagueOwner = (
    await owner.query<{ id: string }>(
      'select owner_account_id as id from public.leagues where id = $1',
      [league],
    )
  ).rows[0]!.id;
}, 120_000);
afterAll(async () => {
  await handing.close();
  await owner.close();
  await db.close();
});

async function madeUpAccount(): Promise<{ id: string; email: string }> {
  const email = `leaving-${fresh()}@example.test`;
  const row = await owner.query<{ id: string }>(
    'insert into public.accounts (email) values ($1) returning id',
    [email],
  );
  return { id: row.rows[0]!.id, email };
}

/** Makes `account` a league-wide admin, if it is not one, and opens an offer to it. */
async function offerTo(account: string): Promise<void> {
  await owner.query(
    `insert into public.role_grants (league_id, account_id, role)
     select $1, $2, 'admin'
     where not exists (
       select 1 from public.role_grants g
       where g.league_id = $1 and g.account_id = $2 and g.role = 'admin'
         and g.scope_type = 'league' and g.revoked_at is null
     )`,
    [league, account],
  );
  await owner.query(
    `update public.leagues
     set ownership_offered_to_account_id = $2, ownership_offered_at = now(),
         ownership_offer_owner_stays_admin = true
     where id = $1`,
    [league, account],
  );
}

/** The change of owner an accepted offer makes ($1 the league, $2 the named admin). */
const acceptedOffer = `update public.leagues
  set owner_account_id = $2, ownership_offered_to_account_id = null,
      ownership_offered_at = null, ownership_offer_owner_stays_admin = null
  where id = $1`;

const ownerNow = async (): Promise<string> =>
  (
    await owner.query<{ id: string }>(
      'select owner_account_id as id from public.leagues where id = $1',
      [league],
    )
  ).rows[0]!.id;

const emailNow = async (account: string): Promise<string> =>
  (
    await owner.query<{ email: string }>('select email from public.accounts where id = $1', [
      account,
    ])
  ).rows[0]!.email;

/** Throws "did not race" unless some session waits for a row's transaction within 10 s. */
async function theyMet(): Promise<void> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_locks
       where locktype in ('transactionid', 'tuple') and not granted`,
    );
    if (row.rows[0]!.n > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('did not race: neither side waited for the other');
}

/** Tracks whether a promise has settled, without swallowing what it settles to. */
function watched<T>(promise: Promise<T>) {
  const state = { settled: false, promise };
  promise.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}

describe('deleting my account while a league is being handed to me (T-693)', () => {
  it('the erasure first: the change of owner waits, then is refused; the league keeps its owner', async () => {
    const me = await madeUpAccount();
    await offerTo(me.id);
    let reached: () => void = () => {};
    const erased = new Promise<void>((resolve) => (reached = resolve));
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const erasing = watched(
      withTransaction(db, { accountId: me.id }, async (scope) => {
        const answer = await eraseAccount(scope);
        reached();
        await gate;
        return answer;
      }),
    );
    try {
      // An erasure that throws before the gate fails here, not by the test's time limit.
      await Promise.race([erased, erasing.promise]);
      const handed = watched(handing.query(acceptedOffer, [league, me.id]));
      await theyMet();
      expect(handed.settled).toBe(false);
      open();
      expect(await erasing.promise).toBe('erased');
      await expect(handed.promise).rejects.toMatchObject({ code: '23514' });
    } finally {
      // A failed check above still lets the erasure end, so the pool can close.
      open();
    }
    expect(await ownerNow()).toBe(leagueOwner);
    expect(await emailNow(me.id)).toBe(`${me.id}@erased.invalid`);
    // The offer to the erased account is ended, so the next case opens its own.
    await owner.query(
      `update public.leagues set ownership_offered_to_account_id = null,
         ownership_offered_at = null, ownership_offer_owner_stays_admin = null where id = $1`,
      [league],
    );
  }, 60_000);

  it('the change of owner first: the erasure waits, then refuses naming the league', async () => {
    const me = await madeUpAccount();
    await offerTo(me.id);
    await handing.exec('begin');
    try {
      await handing.query(acceptedOffer, [league, me.id]);
      const erasing = watched(ownAccountStore(db).erase(me.id));
      await theyMet();
      expect(erasing.settled).toBe(false);
      await handing.exec('commit');
      const answer = await erasing.promise;
      expect(answer.kind).toBe('owns-a-league');
      expect(answer.kind === 'owns-a-league' ? answer.leagues.map((l) => l.leagueId) : []).toEqual([
        league,
      ]);
    } finally {
      await handing.exec('rollback').catch(() => {});
    }
    expect(await emailNow(me.id)).toBe(me.email);
    // Put back, so the next case starts from the league's first owner.
    await offerTo(leagueOwner);
    await owner.query(acceptedOffer, [league, leagueOwner]);
  }, 60_000);
});
