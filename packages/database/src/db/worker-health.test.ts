// Step 2.209 part 2 (0040, T-680, T-681): the worker's beat and the health answer's three
// figures, on PGlite with every migration applied, read and moved as the app's login.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asApp, freshSchema, newLeague, refused } from '../schema/schema.test-helper.ts';
import { createDatabase } from './create-database.ts';
import type { DatabaseHandle } from './database-handle.ts';
import { recordWorkerBeat, workerHealthFigures } from './worker-health.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let leagueId: string;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  leagueId = (await newLeague(pglite)).leagueId;
});
afterAll(async () => {
  await db.close();
});

/** Sets the beat as the tables' owner, `seconds` ago (null: never). */
const beatAgo = (seconds: number | null) =>
  pglite.query(
    seconds === null
      ? 'update worker_watch.beat set beat_at = null'
      : `update worker_watch.beat set beat_at = now() - make_interval(secs => ${seconds})`,
  );

/** Records a waiting job as the app does, due `seconds` ago (negative: later). */
const waitingJob = (seconds: number) =>
  asApp(pglite, { league: leagueId }, (tx) =>
    tx.query(
      `insert into jobs (league_id, type, ids, run_after)
       values ($1, 'email.send', '{}'::jsonb, now() - make_interval(secs => $2))`,
      [leagueId, seconds],
    ),
  );

describe('the worker’s beat and the waiting jobs (0040)', () => {
  it('says no beat and nothing waiting on a new database', async () => {
    await beatAgo(null);
    expect(await workerHealthFigures(db)).toEqual({
      lastBeatAt: null,
      secondsSinceBeat: null,
      waitingJobs: 0,
      oldestWaitingSeconds: null,
    });
  });

  it('moves the beat to now, and a beat 61 s old reads 61', async () => {
    await recordWorkerBeat(db);
    const fresh = await workerHealthFigures(db);
    expect(fresh?.secondsSinceBeat).toBe(0);
    expect(Number.isNaN(Date.parse(fresh?.lastBeatAt ?? ''))).toBe(false);
    await beatAgo(61);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(61);
  });

  it('writes at most once in 15 seconds', async () => {
    await beatAgo(10);
    await recordWorkerBeat(db);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(10);
    await beatAgo(15);
    await recordWorkerBeat(db);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(0);
  });

  it('counts the due waiting jobs of every league and gives the oldest one’s age', async () => {
    await waitingJob(90);
    await waitingJob(30);
    // A retry for later is not yet waiting too long.
    await waitingJob(-600);
    const figures = await workerHealthFigures(db);
    expect(figures?.waitingJobs).toBe(2);
    expect(figures?.oldestWaitingSeconds).toBe(90);
  });

  it('refuses a beat in a transaction with a league or an account set', async () => {
    await expect(
      asApp(pglite, { league: leagueId }, (tx) => tx.query('select public.record_worker_beat()')),
    ).rejects.toMatchObject(refused.privilege);
  });

  it('gives the app’s role no way to the beat but the two functions', async () => {
    await expect(
      asApp(pglite, {}, (tx) => tx.query('select beat_at from worker_watch.beat')),
    ).rejects.toMatchObject(refused.privilege);
    const { rows } = await pglite.query<{ name: string; definer: boolean; grantees: string }>(
      `select p.proname as name, p.prosecdef as definer,
         coalesce((select string_agg(r.rolname, ',' order by r.rolname)
           from aclexplode(p.proacl) a join pg_roles r on r.oid = a.grantee
           where a.privilege_type = 'EXECUTE' and r.rolname <> current_user), '') as grantees
       from pg_proc p
       where p.oid in ('public.record_worker_beat()'::regprocedure,
                       'public.worker_health_figures()'::regprocedure)
       order by 1`,
    );
    expect(rows).toEqual([
      { name: 'record_worker_beat', definer: true, grantees: 'app_user' },
      { name: 'worker_health_figures', definer: true, grantees: 'app_user' },
    ]);
  });

  it('answers null, never an error, when the database cannot be read', async () => {
    const closed = await freshSchema();
    const gone = createDatabase({ kind: 'pglite', pglite: closed });
    // The database stopped under the handle.
    await closed.close();
    expect(await workerHealthFigures(gone)).toBeNull();
    await expect(recordWorkerBeat(gone)).rejects.toThrow(
      'the worker could not record its beat in the database',
    );
  });
});
