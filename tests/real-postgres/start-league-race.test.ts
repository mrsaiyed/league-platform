// "Start a league" sent N times at once by one person (step 2.289 fix 1, T-923): the day's
// limit is counted inside the command's own transaction, after the person's starting lock
// (public.leagues_started_today, 0052), so N starts at once make at most the limit. PGlite
// has one session, so only here can starts meet. Each runs as the app runs it (core's
// startLeague through app_login, the leagues store's own queries). The first is held just
// after it took the lock and counted; the others are started, and the test proves each
// waits on a lock held by the first before letting it commit. A run whose others did not
// wait fails by name ("did not race"). Then each waiting start counts the first's entry
// and is refused.
//
// Beside it, the step's isolation case on the real database (H1 of the review): a start
// that names an existing league's id is refused and writes nothing in that league, and a
// league one person started is no other account's: not in its list of leagues, and its
// commands refuse it.
import { setLeagueName, startLeague, type CommandDeps, type LeaguesTx } from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  commandTransaction,
  divisionsStore,
  jobsStore,
  leaguesStore,
  listMyLeagues,
  withTransaction,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const others = 3;
const db = appDatabase(others + 2);
let owner: PostgresDriver;

beforeAll(async () => {
  owner = await ownerSession();
}, 120_000);
afterAll(async () => {
  await owner.close();
  await db.close();
});

/**
 * True once `count` other sessions wait on an advisory lock, and the one session that is not
 * waiting is among the blockers of each (a waiter is also blocked by those queued before
 * it); false after 10 s.
 */
async function allMet(count: number): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const rows = await owner.query<{ pid: number; holders: number[] }>(
      `select w.pid, pg_blocking_pids(w.pid) as holders
       from (select distinct l.pid from pg_locks l
             where not l.granted and l.locktype = 'advisory'
               and l.pid <> pg_backend_pid()) w`,
    );
    const waiting = new Set(rows.rows.map((r) => r.pid));
    const holders = new Set(rows.rows.flatMap((r) => r.holders).filter((p) => !waiting.has(p)));
    const [first] = holders;
    const each = first !== undefined && rows.rows.every((r) => r.holders.includes(first));
    if (rows.rows.length === count && holders.size === 1 && each) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

function watched<T>(promise: Promise<T>) {
  const state = { settled: false, promise };
  promise.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}

const stores = (scope: Parameters<typeof leaguesStore>[0]) => ({
  jobs: jobsStore(scope),
  leagues: leaguesStore(scope),
  divisions: divisionsStore(scope),
  access: accessStore(scope),
  activity: activityLogStore(scope),
});
const depsOf = (transaction: CommandDeps<LeaguesTx>['transaction']): CommandDeps<LeaguesTx> => ({
  transaction,
  events: [],
  log: () => {},
  now: () => 0,
});
const plain = depsOf(commandTransaction<LeaguesTx>(db, stores));

/** Starts run with these stop, once, right after they took the lock and counted. */
function heldAfterTheCount() {
  let reached: () => void = () => {};
  const counted = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let held = false;
  const deps = depsOf(
    commandTransaction<LeaguesTx>(db, (scope) => {
      const made = stores(scope);
      return {
        ...made,
        leagues: {
          ...made.leagues,
          leaguesStartedToday: async () => {
            const started = await made.leagues.leaguesStartedToday();
            if (held) return started;
            held = true;
            reached();
            await gate;
            return started;
          },
        },
      };
    }),
  );
  return { deps, counted, open };
}

const ownerOf = async (league: string) =>
  (
    await owner.query<{ id: string }>(
      'select owner_account_id as id from public.leagues where id = $1',
      [league],
    )
  ).rows[0]!.id;

const start = (
  accountId: string,
  word: string,
  deps: CommandDeps<LeaguesTx>,
  leagueId: string = randomUUID(),
) =>
  startLeague(
    { leagueId, accountId, requestId: randomUUID() },
    {
      slug: `started-${word}`,
      name: `Made-up Started ${word}`,
      timeZone: 'America/Chicago',
      sportKey: 'basketball',
      perDay: 1,
    },
    deps,
  );

describe(`${others + 1} starts at once by one person, one a day (T-923)`, () => {
  it('the first holds the lock: the others wait, then count it and are refused', async () => {
    const league = await makeMadeUpLeague(`start-${fresh()}`);
    const person = await ownerOf(league);
    const { deps, counted, open } = heldAfterTheCount();
    const one = watched(start(person, fresh(), deps));
    try {
      await counted;
      const rest = Array.from({ length: others }, () => watched(start(person, fresh(), plain)));
      const met = await allMet(others);
      expect(
        met && rest.every((r) => !r.settled),
        'did not race: the other starts did not wait',
      ).toBe(true);
      open();
      expect(await one.promise).toMatchObject({ ok: true });
      for (const r of rest) {
        expect(await r.promise).toEqual({ ok: false, error: { code: 'too-many' } });
      }
    } finally {
      open();
    }
    const made = await owner.query<{ n: number }>(
      `select count(*)::int as n from public.activity_log
       where actor_account_id = $1 and action = 'leagues.create'
         and details ->> 'startedBy' = 'owner'`,
      [person],
    );
    expect(made.rows[0]!.n).toBe(1);
    const owned = await owner.query<{ n: number }>(
      `select count(*)::int as n from public.leagues
       where owner_account_id = $1 and slug like 'started-%'`,
      [person],
    );
    expect(owned.rows[0]!.n).toBe(1);
  }, 120_000);
});

describe('a started league and the other leagues (isolation, step 2.289)', () => {
  const rowsOf = async (league: string) =>
    (
      await owner.query<{ programs: number; entries: number; version: number }>(
        `select (select count(*)::int from public.programs where league_id = $1) as programs,
                (select count(*)::int from public.activity_log where league_id = $1) as entries,
                (select version from public.leagues where id = $1) as version`,
        [league],
      )
    ).rows[0]!;

  it("a start naming an existing league's id is refused and writes nothing in it", async () => {
    const theirs = await makeMadeUpLeague(`theirs-${fresh()}`);
    const mine = await makeMadeUpLeague(`mine-${fresh()}`);
    const person = await ownerOf(mine);
    const before = await rowsOf(theirs);
    expect(await start(person, fresh(), plain, theirs)).toEqual({
      ok: false,
      error: { code: 'league-exists' },
    });
    expect(await rowsOf(theirs)).toEqual(before);
    expect(await ownerOf(theirs)).not.toBe(person);
  }, 120_000);

  it('a started league is not in another account’s leagues, and its commands refuse that account', async () => {
    const starter = await ownerOf(await makeMadeUpLeague(`starter-${fresh()}`));
    const other = await ownerOf(await makeMadeUpLeague(`other-${fresh()}`));
    const id = randomUUID();
    expect(await start(starter, fresh(), plain, id)).toMatchObject({ ok: true });
    const listed = (accountId: string) =>
      withTransaction(db, { accountId }, async (scope) =>
        (await listMyLeagues(scope)).map((row) => row.leagueId),
      );
    expect(await listed(starter)).toContain(id);
    expect(await listed(other)).not.toContain(id);
    const before = await rowsOf(id);
    expect(
      await setLeagueName(
        { leagueId: id, accountId: other, requestId: randomUUID() },
        { name: 'Made-up Taken Over', version: before.version },
        plain,
      ),
    ).toEqual({ ok: false, error: { code: 'not-allowed' } });
    expect(await rowsOf(id)).toEqual(before);
  }, 120_000);
});
