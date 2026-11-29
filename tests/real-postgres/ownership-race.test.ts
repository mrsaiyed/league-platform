// Handing a league over against itself, a withdrawal and a leaving, on two real
// connections (step 2.133 part 3, O-7, R-17, T-708). PGlite has one session, so only here
// can two commands meet. Each runs as the app runs it (core's command through app_login,
// the stores' own queries). The first is held just after it has locked the league row
// (OwnershipStore.lockOwnership, select ... for no key update); the second is started, and the
// test proves it waits on that row (pg_locks, a lock not granted) before letting the first
// commit. Then the second sees what the first did. A case whose second command did not
// wait fails by name ("did not race"): the same calls one after the other would pass it
// otherwise. Every such command first locks the account rows, its own and the owner's
// (lockAccounts), then the league row, erase_account's order (T-719): so accepting and
// the erasure of the accepting account or of the old owner run one after the other (T-713),
// and so does removing someone's access while they leave.
import {
  acceptOwnership,
  leaveLeague,
  revokeGrant,
  offerOwnership,
  withdrawOwnershipOffer,
  type CommandDeps,
  type OwnershipTx,
} from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  commandTransaction,
  eraseAccount,
  jobsStore,
  ownershipStore,
  withTransaction,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(2);
let owner: PostgresDriver;

beforeAll(async () => {
  owner = await ownerSession();
}, 120_000);
afterAll(async () => {
  await owner.close();
  await db.close();
});

/**
 * True once the two racing sessions met: exactly one session waits for a lock, and exactly
 * one other session blocks it (pg_blocking_pids), neither of them this test's own owner
 * session. Only those two pids count, so a wait anywhere else proves nothing (pg_locks:
 * pg_stat_activity hides another login's state). False after 10 s.
 */
async function theTwoMet(): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ waiting: number; held: number }>(
      `select pid as waiting, cardinality(pg_blocking_pids(pid)) as held
       from (select distinct l.pid from pg_locks l
             where not l.granted and l.pid <> pg_backend_pid()) w`,
    );
    const only = row.rows.length === 1 ? row.rows[0]! : undefined;
    if (only !== undefined && only.held === 1) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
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

const stores = (scope: Parameters<typeof ownershipStore>[0]) => ({
  jobs: jobsStore(scope),
  access: accessStore(scope),
  activity: activityLogStore(scope),
  ownership: ownershipStore(scope),
});
const depsOf = (
  transaction: CommandDeps<OwnershipTx>['transaction'],
): CommandDeps<OwnershipTx> => ({
  transaction,
  events: [],
  log: () => {},
  now: () => 0,
});
const plain = depsOf(commandTransaction<OwnershipTx>(db, stores));

/**
 * Commands run with these stop, once, right after they took a lock: the league row's
 * (lockOwnership) or the account rows' before it (lockAccounts).
 */
function heldAfterTheLock(at: 'lockOwnership' | 'lockAccounts' = 'lockOwnership') {
  let reached: () => void = () => {};
  const locked = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let held = false;
  const hold = async () => {
    if (held) return;
    held = true;
    reached();
    await gate;
  };
  const deps = depsOf(
    commandTransaction<OwnershipTx>(db, (scope) => {
      const made = stores(scope);
      return {
        ...made,
        ownership: {
          ...made.ownership,
          lockOwnership: async () => {
            const now = await made.ownership.lockOwnership();
            if (at === 'lockOwnership') await hold();
            return now;
          },
          lockAccounts: async () => {
            const done = await made.ownership.lockAccounts();
            if (at === 'lockAccounts') await hold();
            return done;
          },
        },
      };
    }),
  );
  return { deps, locked, open };
}

/** The account's erasure (0039's erase_account), held open after it ran until `gate`. */
function heldErasure(accountId: string) {
  let reached: () => void = () => {};
  const erased = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  const run = withTransaction(db, { accountId }, async (scope) => {
    const answer = await eraseAccount(scope);
    reached();
    await gate;
    return answer;
  });
  return { run, erased, open };
}

/** A made-up league, its owner, and an admin of it the owner has offered it to. */
async function offeredLeague(): Promise<{ league: string; from: string; to: string }> {
  const league = await makeMadeUpLeague(`hand-${fresh()}`);
  const from = (
    await owner.query<{ id: string }>(
      'select owner_account_id as id from public.leagues where id = $1',
      [league],
    )
  ).rows[0]!.id;
  const to = (
    await owner.query<{ id: string }>(
      `insert into public.accounts (email, display_name) values ($1, 'Madeup Admin') returning id`,
      [`admin-${fresh()}@example.test`],
    )
  ).rows[0]!.id;
  await owner.query(
    `insert into public.role_grants (league_id, account_id, role) values ($1, $2, 'admin')`,
    [league, to],
  );
  const offered = await offerOwnership(
    as(league, from),
    { toAccountId: to, ownerStaysAdmin: true },
    plain,
  );
  expect(offered).toMatchObject({ ok: true });
  return { league, from, to };
}

const as = (leagueId: string, accountId: string) => ({
  leagueId,
  accountId,
  requestId: randomUUID(),
});

async function ownerOf(league: string): Promise<{ owner: string; offeredTo: string | null }> {
  const row = await owner.query<{ owner: string; offered_to: string | null }>(
    `select owner_account_id as owner, ownership_offered_to_account_id as offered_to
     from public.leagues where id = $1`,
    [league],
  );
  return { owner: row.rows[0]!.owner, offeredTo: row.rows[0]!.offered_to };
}

async function adminGrants(league: string, account: string): Promise<number> {
  const row = await owner.query<{ n: number }>(
    `select count(*)::int as n from public.role_grants
     where league_id = $1 and account_id = $2 and role = 'admin' and revoked_at is null`,
    [league, account],
  );
  return row.rows[0]!.n;
}

/**
 * Runs `first` held after its lock, starts `second`, proves it waits ("did not race"
 * otherwise), lets the first commit, and returns both results.
 */
async function race<A, B>(
  first: (deps: CommandDeps<OwnershipTx>) => Promise<A>,
  second: (deps: CommandDeps<OwnershipTx>) => Promise<B>,
): Promise<{ first: A; second: B }> {
  const { deps, locked, open } = heldAfterTheLock();
  const one = watched(first(deps));
  try {
    await locked;
    const two = watched(second(plain));
    const waited = await theTwoMet();
    expect(waited && !two.settled, 'did not race: the second command did not wait').toBe(true);
    open();
    return { first: await one.promise, second: await two.promise };
  } finally {
    // A failed check above still lets the first command end, so the pool can close.
    open();
  }
}

describe('handing a league over, two commands at once (T-708)', () => {
  it('two accepts by the named admin: one owner, the second finds no offer', async () => {
    const { league, from, to } = await offeredLeague();
    const result = await race(
      (deps) => acceptOwnership(as(league, to), {}, deps),
      (deps) => acceptOwnership(as(league, to), {}, deps),
    );
    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false });
    expect(await ownerOf(league)).toEqual({ owner: to, offeredTo: null });
    expect(await adminGrants(league, from)).toBe(1);
    expect(await adminGrants(league, to)).toBe(0);
  }, 120_000);

  it('accept against withdraw: the accept holds, the withdrawal finds the owner moved', async () => {
    const { league, from, to } = await offeredLeague();
    const result = await race(
      (deps) => acceptOwnership(as(league, to), {}, deps),
      (deps) => withdrawOwnershipOffer(as(league, from), {}, deps),
    );
    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false, error: { code: 'not-the-owner' } });
    expect(await ownerOf(league)).toEqual({ owner: to, offeredTo: null });
  }, 120_000);

  it('withdraw against accept: the withdrawal holds, the accept finds no offer', async () => {
    const { league, from, to } = await offeredLeague();
    const result = await race(
      (deps) => withdrawOwnershipOffer(as(league, from), {}, deps),
      (deps) => acceptOwnership(as(league, to), {}, deps),
    );
    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false });
    expect(await ownerOf(league)).toEqual({ owner: from, offeredTo: null });
    expect(await adminGrants(league, to)).toBe(1);
  }, 120_000);

  it('accept against leave: the named admin leaves first, and cannot then take the league', async () => {
    const { league, from, to } = await offeredLeague();
    const result = await race(
      (deps) => leaveLeague(as(league, to), {}, deps),
      (deps) => acceptOwnership(as(league, to), {}, deps),
    );
    expect(result.first).toMatchObject({ ok: true, value: { endedGrants: 1, endedOffer: true } });
    expect(result.second).toMatchObject({ ok: false });
    expect(await ownerOf(league)).toEqual({ owner: from, offeredTo: null });
    expect(await adminGrants(league, to)).toBe(0);
  }, 120_000);

  it('accept against leave: the accept holds, the old owner then leaves as an admin', async () => {
    const { league, from, to } = await offeredLeague();
    const result = await race(
      (deps) => acceptOwnership(as(league, to), {}, deps),
      (deps) => leaveLeague(as(league, from), {}, deps),
    );
    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: true, value: { endedGrants: 1 } });
    expect(await ownerOf(league)).toEqual({ owner: to, offeredTo: null });
    expect(await adminGrants(league, from)).toBe(0);
  }, 120_000);
});

describe('accepting a league against erasing the accepting account (T-713)', () => {
  it('the erasure holds its lock: the accept waits, then finds no open offer', async () => {
    const { league, from, to } = await offeredLeague();
    const erasure = heldErasure(to);
    const settled = watched(erasure.run);
    try {
      await erasure.erased;
      const accept = watched(acceptOwnership(as(league, to), {}, plain));
      const met = await theTwoMet();
      expect(met && !accept.settled, 'did not race: the accept did not wait').toBe(true);
      erasure.open();
      expect(await settled.promise).toBe('erased');
      // Its grants ended, so the offer to it reads as none (T-715).
      expect(await accept.promise).toMatchObject({ ok: false, error: { code: 'no-open-offer' } });
    } finally {
      erasure.open();
    }
    expect(await ownerOf(league)).toEqual({ owner: from, offeredTo: to });
    expect(await adminGrants(league, to)).toBe(0);
  }, 120_000);

  it('the accept holds its lock: the erasure waits, then finds the account owns a league', async () => {
    const { league, to } = await offeredLeague();
    const { deps, locked, open } = heldAfterTheLock('lockAccounts');
    const accept = watched(acceptOwnership(as(league, to), {}, deps));
    try {
      await locked;
      const erasure = watched(
        withTransaction(db, { accountId: to }, (scope) => eraseAccount(scope)),
      );
      const met = await theTwoMet();
      expect(met && !erasure.settled, 'did not race: the erasure did not wait').toBe(true);
      open();
      expect(await accept.promise).toMatchObject({ ok: true });
      expect(await erasure.promise).toBe('owns-a-league');
    } finally {
      open();
    }
    expect(await ownerOf(league)).toEqual({ owner: to, offeredTo: null });
  }, 120_000);
});

describe('the one lock order, account rows then the league (T-719)', () => {
  it('the owner removes a scheduler while the scheduler leaves: both end, no deadlock', async () => {
    const league = await makeMadeUpLeague(`hand-${fresh()}`);
    const from = (await ownerOf(league)).owner;
    const scheduler = (
      await owner.query<{ id: string }>(
        `insert into public.accounts (email, display_name) values ($1, 'Madeup Scheduler') returning id`,
        [`scheduler-${fresh()}@example.test`],
      )
    ).rows[0]!.id;
    const grant = (
      await owner.query<{ id: string }>(
        `insert into public.role_grants (league_id, account_id, role)
         values ($1, $2, 'scheduler') returning id`,
        [league, scheduler],
      )
    ).rows[0]!.id;
    // The removal is held just after it ended the grant (that grant row locked), before it
    // writes its activity row, which points at the league row the leaving has locked.
    let reached: () => void = () => {};
    const ended = new Promise<void>((resolve) => (reached = resolve));
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const held = depsOf(
      commandTransaction<OwnershipTx>(db, (scope) => {
        const made = stores(scope);
        return {
          ...made,
          access: {
            ...made.access,
            revokeGrant: async (id: string, by: string) => {
              const done = await made.access.revokeGrant(id, by);
              reached();
              await gate;
              return done;
            },
          },
        };
      }),
    );
    const revoke = watched(revokeGrant(as(league, from), { grantId: grant }, held));
    try {
      await ended;
      const leave = watched(leaveLeague(as(league, scheduler), {}, plain));
      const met = await theTwoMet();
      expect(met && !leave.settled, 'did not race: the leaving did not wait').toBe(true);
      open();
      expect(await revoke.promise).toMatchObject({ ok: true, value: { grantId: grant } });
      // The grant had ended already: the leaving ends nothing more, and says so.
      expect(await leave.promise).toMatchObject({ ok: true, value: { endedGrants: 0 } });
    } finally {
      open();
    }
    const left = await owner.query<{ n: number }>(
      `select count(*)::int as n from public.role_grants
       where account_id = $1 and revoked_at is null`,
      [scheduler],
    );
    expect(left.rows[0]!.n).toBe(0);
  }, 120_000);

  it("an accept (the owner staying an admin) holds its locks: the old owner's erasure waits, then erases", async () => {
    const { league, from, to } = await offeredLeague();
    const { deps, locked, open } = heldAfterTheLock('lockOwnership');
    const accept = watched(acceptOwnership(as(league, to), {}, deps));
    try {
      await locked;
      const erasure = watched(
        withTransaction(db, { accountId: from }, (scope) => eraseAccount(scope)),
      );
      const met = await theTwoMet();
      expect(met && !erasure.settled, 'did not race: the erasure did not wait').toBe(true);
      open();
      const accepted = await accept.promise;
      expect(accepted).toMatchObject({ ok: true, value: { fromAccountId: from } });
      // They no longer own a league, so the erasure goes ahead, their new grant with it.
      expect(await erasure.promise).toBe('erased');
    } finally {
      open();
    }
    expect(await ownerOf(league)).toEqual({ owner: to, offeredTo: null });
    expect(await adminGrants(league, from)).toBe(0);
  }, 120_000);

  it("the old owner's erasure holds its lock: the accept waits, then takes the league, the owner staying", async () => {
    const { league, from, to } = await offeredLeague();
    const erasure = heldErasure(from);
    const settled = watched(erasure.run);
    try {
      await erasure.erased;
      const accept = watched(acceptOwnership(as(league, to), {}, plain));
      const met = await theTwoMet();
      expect(met && !accept.settled, 'did not race: the accept did not wait').toBe(true);
      erasure.open();
      // They still owned the league, so nothing was erased.
      expect(await settled.promise).toBe('owns-a-league');
      const accepted = await accept.promise;
      expect(accepted).toMatchObject({ ok: true, value: { fromAccountId: from } });
      expect(accepted.ok && accepted.value.formerOwnerGrantId).not.toBe(null);
    } finally {
      erasure.open();
    }
    expect(await ownerOf(league)).toEqual({ owner: to, offeredTo: null });
    expect(await adminGrants(league, from)).toBe(1);
  }, 120_000);
});
