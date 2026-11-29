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
  await pglite.exec(
    'create role made_up_worker_role nologin; grant app_user, queue_owner to made_up_worker_role',
  );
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

/** As the worker's login: app_user and queue_owner, as a hosted worker's (record 053). */
const asWorker = async (tx: { query: (text: string) => Promise<unknown> }) => {
  await tx.query('set local role made_up_worker_role');
};

/** A queue that holds no job of its own (the table queue). */
const none = { waiting: 0, oldestWaitingSeconds: null };

describe('the worker’s beat and the waiting jobs (0040)', () => {
  it('says no beat and nothing waiting on a new database', async () => {
    await beatAgo(null);
    expect(await workerHealthFigures(db)).toEqual({
      lastBeatAt: null,
      secondsSinceBeat: null,
      waitingJobs: 0,
      oldestWaitingSeconds: null,
      queueWaitingJobs: null,
      queueOldestWaitingSeconds: null,
    });
  });

  it('moves the beat to now, and a beat 61 s old reads 61', async () => {
    await recordWorkerBeat(db, none);
    const fresh = await workerHealthFigures(db);
    expect(fresh?.secondsSinceBeat).toBe(0);
    expect(Number.isNaN(Date.parse(fresh?.lastBeatAt ?? ''))).toBe(false);
    await beatAgo(61);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(61);
  });

  it('writes at most once in 15 seconds', async () => {
    await beatAgo(10);
    await recordWorkerBeat(db, none);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(10);
    await beatAgo(15);
    await recordWorkerBeat(db, none);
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

  it('gives pg-boss’s own waiting jobs as the worker wrote them, the age counted on', async () => {
    await beatAgo(null);
    await recordWorkerBeat(db, { waiting: 3, oldestWaitingSeconds: 700 });
    // Twenty seconds on, its oldest has waited twenty seconds more.
    await pglite.query(
      `update worker_watch.beat set beat_at = beat_at - interval '20 seconds',
         queue_oldest_since = queue_oldest_since - interval '20 seconds'`,
    );
    expect(await workerHealthFigures(db)).toMatchObject({
      secondsSinceBeat: 20,
      queueWaitingJobs: 3,
      queueOldestWaitingSeconds: 720,
    });
    await beatAgo(null);
    await recordWorkerBeat(db, none);
    expect(await workerHealthFigures(db)).toMatchObject({
      queueWaitingJobs: 0,
      queueOldestWaitingSeconds: null,
    });
    await expect(recordWorkerBeat(db, { waiting: -1, oldestWaitingSeconds: null })).rejects.toThrow(
      'the worker could not record its beat in the database',
    );
  });

  it('lets the worker’s login (queue_owner) beat and refuses app_user, the website’s role (T-680)', async () => {
    await expect(
      asApp(pglite, {}, (tx) => tx.query('select public.record_worker_beat(0, null)')),
    ).rejects.toMatchObject(refused.privilege);
    await beatAgo(null);
    await pglite.transaction(async (tx) => {
      await asWorker(tx);
      await tx.query('select public.record_worker_beat(0, null)');
    });
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(0);
  });

  it('refuses a beat in a transaction with a league or an account set', async () => {
    await expect(
      asApp(pglite, { league: leagueId }, async (tx) => {
        await asWorker(tx);
        return tx.query('select public.record_worker_beat(0, null)');
      }),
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
       where p.oid in ('public.record_worker_beat(integer, integer)'::regprocedure,
                       'public.worker_health_figures()'::regprocedure)
       order by 1`,
    );
    expect(rows).toEqual([
      { name: 'record_worker_beat', definer: true, grantees: 'queue_owner' },
      { name: 'worker_health_figures', definer: true, grantees: 'app_user' },
    ]);
  });

  it('answers null, never an error, when the database cannot be read', async () => {
    const closed = await freshSchema();
    const gone = createDatabase({ kind: 'pglite', pglite: closed });
    // The database stopped under the handle.
    await closed.close();
    expect(await workerHealthFigures(gone)).toBeNull();
    await expect(recordWorkerBeat(gone, none)).rejects.toThrow(
      'the worker could not record its beat in the database',
    );
  });
});
