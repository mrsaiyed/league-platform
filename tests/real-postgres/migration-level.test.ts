// Step 2.211's done test on a real PostgreSQL (T-48, T-156, T-582): every migration is
// applied here, so a shipped folder one file ahead stands for a database one change
// behind, and one with the newest file left out for a database one change ahead. The web
// app and the worker, each in staging mode as their own made-up logins, refuse the first
// in one sentence and start on the other two; the app's login learns the newest number
// from public.newest_migration() and nothing else of the log. Made-up data only (T-201).
import { createServer } from 'node:net';
import * as databasePackage from '@srleagues/database';
import {
  checkMigrationLevel,
  madeUpShippedFolder,
  newestShippedMigration,
  type ShippedFolder,
  type DatabaseHandle,
  type DatabaseSource,
  type PostgresDriver,
} from '@srleagues/database';
import { createLogger, memorySink } from '@srleagues/observability';
import type { EmailConfirmationQuestion, SignInService } from '@srleagues/providers';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../apps/web/src/server/config-schema.ts';
import { startWebApp, type DatabasePackage } from '../../apps/web/src/server/startup.ts';
import { loadWorkerConfig } from '../../apps/worker/src/config-schema.ts';
import { startWorker } from '../../apps/worker/src/start-worker.ts';
import { appDatabase, ca, dropLogin, fresh, makeLogin, ownerSession } from './server.ts';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });

const opened: DatabaseHandle[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) await db.close();
});

const webDatabase = async (): Promise<DatabasePackage> => ({
  ...databasePackage,
  createDatabase: (source: DatabaseSource) => {
    const db = databasePackage.createDatabase(source);
    opened.push(db);
    return db;
  },
});

const confirming = (): SignInService =>
  ({
    emailConfirmation: async () => 'on',
  }) satisfies EmailConfirmationQuestion as unknown as SignInService;

const guard = { trackerProject: 'madeupprojectref0001', readFile: () => '' };

const word = fresh();
const names = { web: `made_up_web_${word}`, worker: `made_up_worker_${word}` };
const urls = { web: '', worker: '' };
let owner: PostgresDriver;
let ahead: ShippedFolder;
let behind: ShippedFolder;
let newest = 0;
beforeAll(async () => {
  owner = await ownerSession();
  urls.web = await makeLogin(owner, names.web, ['app_user', 'sign_in_store']);
  urls.worker = await makeLogin(owner, names.worker, ['app_user', 'queue_owner']);
  ahead = await madeUpShippedFolder('ahead');
  behind = await madeUpShippedFolder('behind');
  const shipped = await newestShippedMigration();
  if (typeof shipped !== 'number') throw new Error(shipped.reason);
  newest = shipped;
});
afterAll(async () => {
  await dropLogin(owner, names.worker, urls.worker);
  await dropLogin(owner, names.web, urls.web);
  await owner.close();
  await ahead.remove();
  await behind.remove();
});

async function webSays(folder: string | undefined): Promise<string> {
  const config = loadConfig(
    {
      APP_ENV: 'staging',
      PUBLIC_BASE_URL: 'http://localhost:3000',
      TRUSTED_PROXY: 'one',
      EMAIL_FROM: 'hello@example.test',
      SUPABASE_URL: 'https://made-up-project.supabase.example.test',
      SUPABASE_SECRET_KEY: 'made-up-supabase-key',
      TURNSTILE_SITE_KEY: 'made-up-turnstile-site-key',
      TURNSTILE_SECRET_KEY: 'made-up-turnstile-secret-key',
      PLATFORM_DATABASE_URL: urls.web,
      PLATFORM_DATABASE_CA: ca,
    },
    guard,
  );
  return startWebApp(config, {
    database: webDatabase,
    realSignIn: confirming,
    log: () => {},
    ...(folder === undefined ? {} : { migrationsFolder: folder }),
  }).then(
    () => 'started',
    (error: unknown) => String(error),
  );
}

async function workerSays(folder: string | undefined): Promise<string> {
  const { sink } = memorySink();
  const logger = createLogger({ sink, level: 'debug', base: { app: 'worker' } });
  const config = loadWorkerConfig(
    {
      APP_ENV: 'staging',
      PUBLIC_BASE_URL: 'https://leagues.example.test',
      EMAIL_FROM: 'hello@example.test',
      PLATFORM_DATABASE_URL: urls.worker,
      PLATFORM_DATABASE_CA: ca,
      WORKER_HEALTH_PORT: String(await freePort()),
    },
    guard,
  );
  return startWorker(config, {
    logger,
    pollMs: 60_000,
    ...(folder === undefined ? {} : { migrationsFolder: folder }),
  }).then(
    async (running) => {
      await running.stop();
      return 'started';
    },
    (error: unknown) => String(error),
  );
}

const four = (version: number) => String(version).padStart(4, '0');
const behindSentence = (again: string) =>
  `the database is behind this version, with 1 database change missing: it holds migration ${four(newest)} and this version needs ${four(newest + 1)}; apply the migrations first, as docs/operations/releasing-and-going-back.md says, then ${again}.`;

describe('each program and the database’s migrations, on a real PostgreSQL (step 2.211)', () => {
  it('the website refuses a database one change behind, starts level with it and one ahead', async () => {
    expect(await webSays(ahead.folder)).toBe(
      `StartupError: The web app cannot start: ${behindSentence('start the app again')}`,
    );
    expect(await webSays(undefined)).toBe('started');
    expect(await webSays(behind.folder)).toBe('started');
  });

  it('the worker refuses a database one change behind, starts level with it and one ahead', async () => {
    expect(await workerSays(ahead.folder)).toBe(
      `WorkerStartError: The worker cannot start: ${behindSentence('start the worker again')}`,
    );
    expect(await workerSays(undefined)).toBe('started');
    expect(await workerSays(behind.folder)).toBe('started');
  });

  it('the app’s login learns the newest number and nothing else of the log', async () => {
    const db = appDatabase(1);
    opened.push(db);
    expect(await checkMigrationLevel(db)).toEqual({
      state: 'level',
      held: newest,
      shipped: newest,
    });
    const app = await databasePackage.connectPostgresDriver(urls.web, { ca });
    try {
      for (const asked of [
        'select count(*) from migration_log.applied',
        'select name from migration_log.applied',
      ]) {
        await expect(app.query(asked)).rejects.toThrow(/permission denied/);
      }
      await app.exec('set role app_user');
      await expect(app.query('select * from migration_log.applied')).rejects.toThrow(
        /permission denied/,
      );
      const { rows } = await app.query('select public.newest_migration() as newest');
      expect(rows).toEqual([{ newest }]);
    } finally {
      await app.close();
    }
  });
});
