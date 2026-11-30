// What happens once, when the worker starts (T7 §1, §9; T8 §7; T-30, T-60). Any
// problem stops the start, with plain words that name a setting, never its value,
// and closes whatever was opened.
//
// 1. The settings were read and checked before this is called (config.ts).
// 2. Local work and tests (APP_ENV local or test) run on a made-up database in
//    memory and never open an address (T-201); staging and production open
//    PLATFORM_DATABASE_URL, with the server's certificate always checked, against
//    PLATFORM_DATABASE_CA when it is given (step 2.203). A connection that fails is told
//    in fixed words by the driver's code: the certificate, the login, or not reached.
// 3. The database must hold every change in the migrations folder shipped with this
//    version (step 2.211, checkMigrationLevel): one behind is refused in one sentence
//    naming how many are missing and the release procedure; level or ahead goes on.
// 4. The login role is checked (checkWorkerLoginRole, T-60): a superuser, a role that
//    bypasses row-level security, or the tables' owner stops the start, and so does a
//    hole in the league fence itself (step 2.238, check-fence.ts in the database package).
//    It is the website's check, but the login may hold queue_owner and own pg-boss's
//    tables in pgboss, so it starts again after pg-boss made them (T-490).
// 5. With pg-boss on a hosted database, its schema is checked (checkQueueSchema,
//    T-257): the release makes it, the worker never does (record 053).
// 6. The health check starts listening (WORKER_HEALTH_PORT). It answers 503 until
//    the queue has looked at the jobs table once, then 200 for as long as each look
//    keeps working (the heartbeat, T8 §7).
// 7. The queue starts with the job handlers.
// 8. The nightly timer starts (step 2.91): one bin.empty job per league and the sign-in
//    store's tidy, each night at NIGHTLY_RUN_AT (UTC). It stops first on the way out.
//
// 9. Once the queue runs, each look that worked also records the worker's beat in the
//    database, with pg-boss's own waiting jobs, at most once in 15 seconds (database-beat.ts,
//    step 2.209 part 2): the website's /api/v1/health/everything reads it with the jobs
//    waiting and the oldest one's age (public.worker_health_figures, 0040, record 053), so
//    one outside check covers both.
import type { Server } from 'node:http';
import {
  checkMigrationLevel,
  checkQueueSchema,
  checkWorkerLoginRole,
  connectCauseOf,
  serverCodeOf,
  madeUpDatabase,
  migrationLevelRefusal,
  recordWorkerBeat,
  type DatabaseHandle,
  type DatabaseSource,
  type MadeUpDatabase,
  type MigrationLevel,
} from '@srleagues/database';
import { errorReporterFor, type ErrorReporter, type Logger } from '@srleagues/observability';
import type { WorkerConfig } from './config-schema.ts';
import { createDatabaseBeat } from './database-beat.ts';
import { createHeartbeat, startHealthServer } from './health.ts';
import { startNightlyTimer } from './nightly-timer.ts';
import { startSignInRemovals } from './sign-in-removals.ts';
import { wireWorker, type WiredWorker } from './wire-worker.ts';

export class WorkerStartError extends Error {
  constructor(message: string) {
    super(`The worker cannot start: ${message}`);
    this.name = 'WorkerStartError';
  }
}

export type StartWorkerDeps = {
  readonly logger: Logger;
  /** Where errors are reported (step 2.209). Default: the one ERROR_REPORTS names. */
  readonly errorReporter?: ErrorReporter;
  /** Opens the made-up database for local work and tests. Default: a new one in memory. */
  readonly madeUpDatabase?: () => Promise<MadeUpDatabase>;
  /** How often the queue looks for due jobs, in ms. Default 1 second. */
  readonly pollMs?: number;
  /** A last look older than this makes the health check answer 503. Default 60 seconds. */
  readonly heartbeatMaxAgeMs?: number;
  /** The login role check (T-60), replaceable in tests. Default: checkWorkerLoginRole. */
  readonly checkLoginRole?: (db: DatabaseHandle) => Promise<string[]>;
  /** pg-boss's schema check (T-257), replaceable in tests. Default: checkQueueSchema. */
  readonly checkQueueSchema?: (db: DatabaseHandle) => Promise<string[]>;
  /**
   * The migrations folder this version was shipped with (step 2.211); left out, the
   * repository's own `supabase/migrations`. Tests give a folder one file ahead or behind.
   */
  readonly migrationsFolder?: string;
  /** The migration level check (step 2.211), replaceable in tests. Default: checkMigrationLevel. */
  readonly checkMigrationLevel?: (db: DatabaseHandle, folder?: string) => Promise<MigrationLevel>;
};

export type RunningWorker = {
  readonly db: DatabaseHandle;
  readonly queue: 'table' | 'pg-boss';
  readonly email: 'resend' | 'capture';
  /** The port the health check listens on (useful when WORKER_HEALTH_PORT is 0). */
  readonly healthPort: number;
  /** Stops taking jobs, waits for the ones in hand (T7 §9), then closes everything. */
  readonly stop: () => Promise<void>;
};

const kindOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);

type ConnectCause = ReturnType<typeof connectCauseOf>;

const notReached =
  'the database could not be reached: check the address and port in PLATFORM_DATABASE_URL and that the database is running, then start the worker again.';

/**
 * Why the database could not be used, in fixed words naming what to set (step 2.203, the
 * same three cases as the web app's, record 082): the certificate was not accepted, the
 * login was refused, or the server was not reached. Told by the driver's error code only
 * (connectCauseOf); never its message, which may hold the address and its password.
 */
const databaseRefusals: Readonly<Record<ConnectCause, string>> = {
  certificate:
    'the database’s certificate was not accepted: set PLATFORM_DATABASE_CA to the database’s own certificate (its PEM text, or the path of a file holding it; for Supabase, the one on the project’s database settings page), then start the worker again.',
  ssl: 'the database would not take an encrypted connection: check that PLATFORM_DATABASE_URL is the hosted database’s address, then start the worker again.',
  login:
    'the database refused the login: check the worker’s own login and its password in PLATFORM_DATABASE_URL, then start the worker again.',
  database:
    'the database named at the end of PLATFORM_DATABASE_URL does not exist there: check its name in the address, then start the worker again.',
  host: notReached,
  network: notReached,
  timeout: notReached,
  refused:
    'the database answered but refused the start: check the login name and the database name in PLATFORM_DATABASE_URL, then start the worker again.',
  unknown: notReached,
};

/**
 * The sentence for a database that refused the worker's start, by the error's code; when
 * the server answered, with its 5-character code (not a secret), never its words.
 */
export const workerDatabaseRefusal = (error: unknown): string => {
  const cause = connectCauseOf(error);
  const code = serverCodeOf(error);
  return cause === 'refused' && code !== null
    ? databaseRefusals[cause].replace(': check', ` (code ${code}): check`)
    : databaseRefusals[cause];
};

export async function startWorker(
  config: WorkerConfig,
  deps: StartWorkerDeps,
): Promise<RunningWorker> {
  const local = config.APP_ENV === 'local' || config.APP_ENV === 'test';
  const queueKind = local ? 'table' : 'pg-boss';
  const closing: (() => Promise<void>)[] = [];
  const closeAll = async () => {
    for (const close of closing.splice(0).reverse()) {
      try {
        await close();
      } catch (error) {
        deps.logger.warn('worker.close_failed', { kind: kindOf(error) });
      }
    }
  };

  try {
    let source: DatabaseSource;
    if (local) {
      // The worker's own login, which holds queue_owner and so may beat (step 2.209 part 2).
      const made = await (deps.madeUpDatabase ?? (() => madeUpDatabase({ as: 'worker' })))();
      closing.push(() => made.close());
      source = made.source;
    } else {
      if (config.PLATFORM_DATABASE_URL === undefined) {
        throw new WorkerStartError(
          `PLATFORM_DATABASE_URL is needed when APP_ENV is ${config.APP_ENV}.`,
        );
      }
      source = {
        kind: 'postgres',
        url: config.PLATFORM_DATABASE_URL,
        // Handed to both connections, the database's and pg-boss's (wire-worker.ts);
        // left out, the computer's own certificate authorities are used.
        ...(config.PLATFORM_DATABASE_CA === undefined ? {} : { ca: config.PLATFORM_DATABASE_CA }),
      };
    }

    const heartbeat = createHeartbeat({
      queue: queueKind,
      maxAgeMs: deps.heartbeatMaxAgeMs ?? 60_000,
    });
    // The database beat starts once the queue may run (below); until then a look beats
    // only the worker's own health check.
    let databaseBeat: () => void = () => {};
    let wired: WiredWorker;
    try {
      wired = wireWorker(
        {
          appEnv: config.APP_ENV,
          database: source,
          resendApiKey: config.RESEND_API_KEY,
          signInService:
            config.SUPABASE_URL !== undefined && config.SUPABASE_SECRET_KEY !== undefined
              ? { projectUrl: config.SUPABASE_URL, secretKey: config.SUPABASE_SECRET_KEY }
              : undefined,
          captureDirectory: config.EMAIL_CAPTURE_DIR,
          // Only a scheme and host (config-schema.ts): the web app has no base path.
          siteOrigin: config.PUBLIC_BASE_URL,
          sendingAddress: config.EMAIL_FROM,
          errorReporter: deps.errorReporter ?? errorReporterFor(config.ERROR_REPORTS, deps.logger),
          queue: {
            onPolled: () => {
              heartbeat.beat();
              databaseBeat();
            },
            ...(deps.pollMs === undefined ? {} : { pollMs: deps.pollMs }),
          },
        },
        deps.logger,
      );
    } catch (error) {
      // wireWorker's own refusals are fixed words about a setting, never its value.
      throw new WorkerStartError(
        error instanceof Error ? error.message : 'its settings are unusable.',
      );
    }
    closing.push(() => wired.close());

    // Step 2.211 (T-48, T-156): a database holding fewer changes than the shipped folder
    // is refused before anything else asks it for a table; level or ahead goes on.
    let refusal: string | null;
    try {
      refusal = migrationLevelRefusal(
        await (deps.checkMigrationLevel ?? checkMigrationLevel)(wired.db, deps.migrationsFolder),
        'start the worker again',
      );
    } catch (error) {
      deps.logger.error('worker.database_unreachable', {
        kind: kindOf(error),
        cause: connectCauseOf(error),
      });
      throw new WorkerStartError(workerDatabaseRefusal(error));
    }
    if (refusal !== null) throw new WorkerStartError(refusal);

    let problems: string[];
    try {
      problems = await (deps.checkLoginRole ?? checkWorkerLoginRole)(wired.db);
      if (problems.length === 0 && queueKind === 'pg-boss' && source.kind === 'postgres') {
        problems = await (deps.checkQueueSchema ?? checkQueueSchema)(wired.db);
      }
    } catch (error) {
      // The driver's message may hold the address; it is not repeated here.
      deps.logger.error('worker.database_unreachable', {
        kind: kindOf(error),
        cause: connectCauseOf(error),
      });
      throw new WorkerStartError(workerDatabaseRefusal(error));
    }
    if (problems.length > 0) {
      throw new WorkerStartError(
        `the database login role is not fit for the worker (T-60, T-257): ${problems.join('; ')}.`,
      );
    }

    let server: Server;
    try {
      server = await startHealthServer(heartbeat, config.WORKER_HEALTH_PORT);
    } catch (error) {
      deps.logger.error('worker.health_failed', { kind: kindOf(error) });
      throw new WorkerStartError('the health check could not listen on WORKER_HEALTH_PORT.');
    }
    closing.push(() => new Promise<void>((done) => server.close(() => done())));
    const address = server.address();
    const healthPort = typeof address === 'object' && address !== null ? address.port : 0;

    const beat = createDatabaseBeat({
      // The queue's own waiting jobs (pg-boss's, T-681), then the beat, as the worker's login.
      record: async () => recordWorkerBeat(wired.db, await wired.queue.waitingOfItsOwn()),
      logger: deps.logger,
    });
    databaseBeat = beat.beat;
    closing.push(() => beat.stop());

    try {
      await wired.queue.start(wired.handlers);
    } catch (error) {
      deps.logger.error('worker.queue_failed', { kind: kindOf(error) });
      // pg-boss opens its own connections, with the same certificate: a refusal of those
      // is told as the database's; anything else is the queue's own.
      const cause = connectCauseOf(error);
      throw new WorkerStartError(
        cause === 'unknown' ? 'the queue could not start.' : workerDatabaseRefusal(error),
      );
    }

    const nightly = startNightlyTimer({
      at: config.NIGHTLY_RUN_AT,
      work: wired.nightly,
      logger: deps.logger,
      now: () => new Date(),
    });
    closing.push(() => nightly.stop());

    // The sign-in users erasures queued for removal, asked again every five minutes (T-695).
    // Without the sign-in settings each round logs the rows waiting instead (T-702).
    if (wired.signInRemovals.remove === null) deps.logger.warn('worker.sign_in_removals_off', {});
    const removals = startSignInRemovals({
      work: wired.signInRemovals,
      logger: deps.logger,
      everyMs: 5 * 60 * 1000,
    });
    closing.push(() => removals.stop());

    deps.logger.info('worker.started', {
      appEnv: config.APP_ENV,
      queue: wired.queue.kind,
      // Not `email`: the logger hides any key with that word in it (T-86).
      sender: wired.emailKind,
      healthPort,
    });
    let stopped: Promise<void> | undefined;
    return {
      db: wired.db,
      queue: wired.queue.kind,
      email: wired.emailKind,
      healthPort,
      stop: () => {
        stopped ??= (async () => {
          deps.logger.info('worker.stopping', {});
          await closeAll();
          deps.logger.info('worker.stopped', {});
        })();
        return stopped;
      },
    };
  } catch (error) {
    await closeAll();
    throw error;
  }
}
