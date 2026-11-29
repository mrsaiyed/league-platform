// Erasing a person against an export's build, on two real connections (T-563, the look's
// H1 of step 2.132). PGlite has one session, so only here can the two meet. The build runs
// as the worker runs it (core's buildLeagueExport through app_login, the exports store's
// own queries); the erasure is empty_person_in_place as the tables' owner, as erase_account,
// empty_person and the bin's purge call it. Both orders: the build first (the erasure waits
// for the league's export lock, then empties the file just saved) and the erasure first (the
// build waits, then reads the person emptied). And 0036's one statement alone: a save made
// without the lock and not yet committed is waited for and still expired.
import { buildLeagueExport, type ExportsTx } from '@srleagues/core';
import {
  commandTransaction,
  exportsStore,
  jobsStore,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(2);
let owner: PostgresDriver;
let erasing: PostgresDriver;
let league: string;
let ownerAccount: string;

beforeAll(async () => {
  league = await makeMadeUpLeague(`erase-${fresh()}`);
  owner = await ownerSession();
  erasing = await ownerSession();
  ownerAccount = (
    await owner.query<{ id: string }>(
      'select owner_account_id as id from public.leagues where id = $1',
      [league],
    )
  ).rows[0]!.id;
}, 120_000);
afterAll(async () => {
  await erasing.close();
  await owner.close();
  await db.close();
});

async function person(word: string): Promise<{ id: string; name: string }> {
  const name = `Racer${word}${fresh()}`;
  const row = await owner.query<{ id: string }>(
    `insert into public.people (league_id, first_name, last_name, contact_email)
     values ($1, $2, 'Madeup', $3) returning id`,
    [league, name, `${name.toLowerCase()}@example.test`],
  );
  return { id: row.rows[0]!.id, name };
}

async function askedExport(): Promise<string> {
  const row = await owner.query<{ id: string }>(
    `insert into public.exports (league_id, account_id, request_key)
     values ($1, $2, $3) returning id`,
    [league, ownerAccount, `race-${fresh()}`],
  );
  return row.rows[0]!.id;
}

async function exportNow(id: string) {
  const row = await owner.query<{ status: string; file: Uint8Array | null; version: number }>(
    'select status, file, version from public.exports where id = $1',
    [id],
  );
  return row.rows[0]!;
}

/** True once some session waits for an advisory lock; false after 10 s of none. */
async function someoneWaitsForTheLock(): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ n: number }>(
      "select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted",
    );
    if (row.rows[0]!.n > 0) return true;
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

const context = () => ({ leagueId: league, accountId: null, requestId: randomUUID() });

describe("an erasure and an export's build of the same league", () => {
  it('the build first: the erasure waits for its commit, then empties the file it saved', async () => {
    const { id: personId } = await person('first');
    const exportId = await askedExport();
    let reached: () => void = () => {};
    const atSave = new Promise<void>((resolve) => (reached = resolve));
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const run = commandTransaction<ExportsTx>(db, (scope) => {
      const store = exportsStore(scope);
      return {
        jobs: jobsStore(scope),
        exports: {
          ...store,
          save: async (...args) => {
            reached();
            await gate;
            return store.save(...args);
          },
        },
      };
    });
    const building = watched(run(context(), (tx) => buildLeagueExport(tx, exportId, new Date())));
    await atSave;
    try {
      const erasure = watched(
        erasing.query<{ r: string }>('select public.empty_person_in_place($1, $2) as r', [
          league,
          personId,
        ]),
      );
      expect(await someoneWaitsForTheLock()).toBe(true);
      expect(erasure.settled).toBe(false);
      open();
      expect(await building.promise).toBe('built');
      expect((await erasure.promise).rows[0]!.r).toBe('erased');
    } finally {
      // A failed check above still lets the build end, so the pool can close.
      open();
    }
    const after = await exportNow(exportId);
    expect(after.status).toBe('expired');
    expect(after.file).toBeNull();
  }, 60_000);

  it('the erasure first: the build waits for its commit, then reads the person emptied', async () => {
    const { id: personId, name } = await person('second');
    const exportId = await askedExport();
    await erasing.exec('begin');
    try {
      const erased = await erasing.query<{ r: string }>(
        'select public.empty_person_in_place($1, $2) as r',
        [league, personId],
      );
      expect(erased.rows[0]!.r).toBe('erased');
      const run = commandTransaction<ExportsTx>(db, (scope) => ({
        jobs: jobsStore(scope),
        exports: exportsStore(scope),
      }));
      const building = watched(run(context(), (tx) => buildLeagueExport(tx, exportId, new Date())));
      expect(await someoneWaitsForTheLock()).toBe(true);
      expect(building.settled).toBe(false);
      await erasing.exec('commit');
      // Built on its first try: it read after the erasure, so nothing moved under it.
      expect(await building.promise).toBe('built');
    } finally {
      await erasing.exec('rollback').catch(() => {});
    }
    const after = await exportNow(exportId);
    expect(after.status).toBe('ready');
    // The zip is stored, not compressed, so the people file's text is in its bytes.
    const text = Buffer.from(after.file!).toString('utf8');
    expect(text).toContain('people.csv');
    expect(text).toContain(personId);
    expect(text).not.toContain(name);
  }, 60_000);

  it("0036's one statement: a save not yet committed is waited for and still expired", async () => {
    const { id: personId } = await person('third');
    const exportId = await askedExport();
    const before = await exportNow(exportId);
    // A save as update-export.ts makes it, here without the lock, so only the statement holds.
    await owner.exec('begin');
    try {
      await owner.query(
        `update public.exports set status = 'ready', file_name = 'x.zip', file = '\\x504b'::bytea,
           ready_at = now(), expires_at = now() + interval '24 hours', failure = null,
           version = $3::int + 1
         where league_id = $1 and id = $2 and version = $3::int`,
        [league, exportId, before.version],
      );
      const erasure = watched(
        erasing.query<{ r: string }>('select public.empty_person_in_place($1, $2) as r', [
          league,
          personId,
        ]),
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(erasure.settled).toBe(false);
      await owner.exec('commit');
      expect((await erasure.promise).rows[0]!.r).toBe('erased');
    } finally {
      await owner.exec('rollback').catch(() => {});
    }
    const after = await exportNow(exportId);
    expect(after.status).toBe('expired');
    expect(after.file).toBeNull();
    expect(after.version).toBe(before.version + 2);
  }, 60_000);
});
