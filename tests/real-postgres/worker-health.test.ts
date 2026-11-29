// Step 2.209 part 2 on a real PostgreSQL (0040, T-680, T-681): the website's login runs
// the health answer's owner-run function, only the worker's login (app_user and
// queue_owner) may beat, the website's login is refused the beat, and a login with no role
// of the app (an anonymous one) is refused both. Made-up data only (T-201).
import {
  connectPostgresDriver,
  createDatabase,
  recordWorkerBeat,
  workerHealthFigures,
  type DatabaseHandle,
  type PostgresDriver,
} from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, ca, dropLogin, fresh, makeLogin, ownerSession } from './server.ts';

const word = fresh();
const names = {
  web: `made_up_web_${word}`,
  worker: `made_up_worker_${word}`,
  nobody: `made_up_nobody_${word}`,
};
const urls = { web: '', worker: '', nobody: '' };
const none = { waiting: 0, oldestWaitingSeconds: null };
let owner: PostgresDriver;
let db: DatabaseHandle;
beforeAll(async () => {
  owner = await ownerSession();
  urls.web = await makeLogin(owner, names.web, ['app_user', 'sign_in_store']);
  urls.worker = await makeLogin(owner, names.worker, ['app_user', 'queue_owner']);
  urls.nobody = await makeLogin(owner, names.nobody, []);
  db = appDatabase(1);
});
afterAll(async () => {
  await db.close();
  await dropLogin(owner, names.web, urls.web);
  await dropLogin(owner, names.worker, urls.worker);
  await dropLogin(owner, names.nobody, urls.nobody);
  await owner.close();
});

describe('the worker’s beat and the waiting jobs on a real PostgreSQL (0040)', () => {
  it('the worker’s login moves the beat, with pg-boss’s figures, and the app reads them', async () => {
    await owner.exec(`update worker_watch.beat set beat_at = now() - interval '61 seconds'`);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(61);
    const worker = createDatabase({ kind: 'postgres', url: urls.worker, ca, maxConnections: 1 });
    try {
      await recordWorkerBeat(worker, { waiting: 2, oldestWaitingSeconds: 30 });
    } finally {
      await worker.close();
    }
    const figures = await workerHealthFigures(db);
    expect(figures?.secondsSinceBeat).toBe(0);
    expect(figures?.queueWaitingJobs).toBe(2);
    expect(figures?.queueOldestWaitingSeconds).toBe(30);
    expect(typeof figures?.waitingJobs).toBe('number');
  });

  it('refuses the beat to the website’s login, as itself and as app_user (T-680)', async () => {
    const web = createDatabase({ kind: 'postgres', url: urls.web, ca, maxConnections: 1 });
    try {
      await expect(recordWorkerBeat(web, none)).rejects.toThrow(
        'the worker could not record its beat in the database',
      );
    } finally {
      await web.close();
    }
    const driver = await connectPostgresDriver(urls.web, { ca });
    try {
      await expect(driver.query('select public.record_worker_beat(0, null)')).rejects.toThrow(
        /permission denied/,
      );
      await driver.exec('set role app_user');
      await expect(driver.query('select public.record_worker_beat(0, null)')).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await driver.close();
    }
  });

  it('runs as its owner for the website’s login, which still cannot read the beat itself', async () => {
    const web = await connectPostgresDriver(urls.web, { ca });
    try {
      await web.exec('set role app_user');
      const { rows } = await web.query<{ waiting_jobs: number }>(
        'select waiting_jobs from public.worker_health_figures()',
      );
      expect(rows).toHaveLength(1);
      await expect(web.query('select beat_at from worker_watch.beat')).rejects.toThrow(
        /permission denied/,
      );
      const { rows: owners } = await web.query<{ owner: string; definer: boolean }>(
        `select pg_get_userbyid(p.proowner) as owner, p.prosecdef as definer from pg_proc p
         where p.oid = 'public.worker_health_figures()'::regprocedure`,
      );
      expect(owners[0]?.definer).toBe(true);
      expect(owners[0]?.owner).not.toBe(names.web);
    } finally {
      await web.close();
    }
  });

  it('refuses a login with no role of the app', async () => {
    const nobody = await connectPostgresDriver(urls.nobody, { ca });
    try {
      for (const asked of [
        'select * from public.worker_health_figures()',
        'select public.record_worker_beat(0, null)',
        'select beat_at from worker_watch.beat',
      ]) {
        await expect(nobody.query(asked)).rejects.toThrow(/permission denied/);
      }
    } finally {
      await nobody.close();
    }
  });
});
