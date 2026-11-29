// Restoring a deleted league (0039, step 2.133 fix round 2) on two real connections: the
// restore reads the league's unfinished work only once it holds the league's row, so a
// transaction that held the league and queued an export's job meanwhile is seen, and the
// export is not queued a second time. PGlite has one session, so only here can a restore
// wait for another transaction.
import {
  openLeagueMakingTarget,
  restoreLeague,
  type LeagueMakingTarget,
  type PostgresDriver,
} from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ca, fresh, makeMadeUpLeague, ownerSession, server } from './server.ts';

const word = `restore-${fresh()}`;
let owner: PostgresDriver;
let holder: PostgresDriver;
let target: LeagueMakingTarget;
let league: string;

const first = async <T>(sql: string, values: unknown[] = []) =>
  (await owner.query<T>(sql, values)).rows[0]!;

beforeAll(async () => {
  league = await makeMadeUpLeague(word);
  owner = await ownerSession();
  holder = await ownerSession();
  const opened = await openLeagueMakingTarget({
    kind: 'hosted',
    migration: { url: server.ownerUrl, ca },
    app: { url: server.appUrl, ca },
  });
  if (!opened.ok) throw new Error(`refused: ${JSON.stringify(opened.problem)}`);
  target = opened.target;
}, 120_000);
afterAll(async () => {
  await target.close();
  await holder.close();
  await owner.close();
});

/** True once some session waits for a row's transaction; false after 10 s of none. */
async function someoneWaitsForARow(): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_locks
       where locktype in ('transactionid', 'tuple') and not granted`,
    );
    if (row.rows[0]!.n > 0) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

describe('restoring a deleted league while another transaction holds it', () => {
  it('reads the unfinished work after the lock: an export whose job was queued meanwhile is queued once', async () => {
    const ownerAccount = (
      await first<{ id: string }>(
        'select owner_account_id as id from public.leagues where id = $1',
        [league],
      )
    ).id;
    const exportId = (
      await first<{ id: string }>(
        `insert into public.exports (league_id, account_id, request_key, status)
         values ($1, $2, 'k-lock', 'preparing') returning id::text as id`,
        [league, ownerAccount],
      )
    ).id;
    await owner.query(
      `update public.leagues set deleted_at = now() - interval '1 day',
         deleted_by_account_id = owner_account_id where id = $1`,
      [league],
    );
    // Another transaction holds the league and queues the export's job.
    await holder.exec('begin');
    await holder.query('select 1 from public.leagues where id = $1 for update', [league]);
    await holder.query(
      `insert into public.jobs (league_id, type, ids)
       values ($1, 'exports.build', jsonb_build_object('exportId', $2::text))`,
      [league, exportId],
    );
    const restored = restoreLeague(target, {
      slug: `made-up-${word}`,
      staffEmail: `staff-${word}@example.test`,
    });
    expect(await someoneWaitsForARow()).toBe(true);
    await holder.exec('commit');
    expect(await restored).toMatchObject({ ok: true });

    const waiting = await first<{ n: number }>(
      `select count(*)::int as n from public.jobs
       where league_id = $1 and type = 'exports.build' and state = 'waiting'
         and ids ->> 'exportId' = $2`,
      [league, exportId],
    );
    expect(waiting.n).toBe(1);
  }, 60_000);
});
