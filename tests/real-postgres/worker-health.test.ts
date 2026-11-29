// Step 2.209 part 2 on a real PostgreSQL (0040, T-680, T-681): the website's login runs
// the health answer's owner-run function and the worker's beat, and a login with no role
// of the app (an anonymous one) is refused both. Made-up data only (T-201).
import {
  connectPostgresDriver,
  recordWorkerBeat,
  workerHealthFigures,
  type DatabaseHandle,
  type PostgresDriver,
} from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, ca, dropLogin, fresh, makeLogin, ownerSession } from './server.ts';

const word = fresh();
const names = { web: `made_up_web_${word}`, nobody: `made_up_nobody_${word}` };
const urls = { web: '', nobody: '' };
let owner: PostgresDriver;
let db: DatabaseHandle;
beforeAll(async () => {
  owner = await ownerSession();
  urls.web = await makeLogin(owner, names.web, ['app_user', 'sign_in_store']);
  urls.nobody = await makeLogin(owner, names.nobody, []);
  db = appDatabase(1);
});
afterAll(async () => {
  await db.close();
  await dropLogin(owner, names.web, urls.web);
  await dropLogin(owner, names.nobody, urls.nobody);
  await owner.close();
});

describe('the worker’s beat and the waiting jobs on a real PostgreSQL (0040)', () => {
  it('the app’s login moves the beat and reads the three figures', async () => {
    await owner.exec(`update worker_watch.beat set beat_at = now() - interval '61 seconds'`);
    expect((await workerHealthFigures(db))?.secondsSinceBeat).toBe(61);
    await recordWorkerBeat(db);
    const figures = await workerHealthFigures(db);
    expect(figures?.secondsSinceBeat).toBe(0);
    expect(typeof figures?.waitingJobs).toBe('number');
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
        'select public.record_worker_beat()',
        'select beat_at from worker_watch.beat',
      ]) {
        await expect(nobody.query(asked)).rejects.toThrow(/permission denied/);
      }
    } finally {
      await nobody.close();
    }
  });
});
