// The one outside check for both programs (step 2.209 part 2, record 053, T-142, T-682):
// GET /api/v1/health/everything is 200 only when the website started, its database answers
// and the worker is well: its last beat at most workerBeatMaxAgeSeconds old, and no job,
// of the jobs table or of pg-boss (which the worker counts with its beat, T-681), waiting
// longer than jobWaitMaxSeconds. Otherwise 503. /api/v1/health stays about the website and
// its database only (health.ts): Render's deploy gate and the test copy's checks wait for
// it, and a stopped worker must not take the website out.
//
// The answer is public, so it gives four fixed words and no count, age or time (T-684):
// the platform's volume and the moment the worker stopped are not told to everyone. The
// figures are read through one owner-run function (packages/database's
// workerHealthFigures), within databaseAnswerMs. The made-up stand-in has no database and
// no worker: 'none', 200.
import type { WorkerHealthFigures } from '@srleagues/database';
import { databaseAnswerMs } from './health.ts';

/** A worker beat older than this many seconds makes the answer 503 (T-682). */
export const workerBeatMaxAgeSeconds = 60;

/** A due job waiting longer than this many seconds, of either kind, is late (T-684). */
export const jobWaitMaxSeconds = 600;

export type EverythingHealth = {
  readonly status: 'ok' | 'down';
  readonly checks: {
    /** Whether the website started. */
    readonly website: 'ok' | 'failed';
    /** 'none' on the made-up stand-in, which has no database. */
    readonly database: 'ok' | 'failed' | 'none';
    /** 'late' when the beat is older than workerBeatMaxAgeSeconds or never was. */
    readonly worker: 'ok' | 'late' | 'unknown' | 'none';
    /** 'late' when a due job of either kind has waited over jobWaitMaxSeconds. */
    readonly jobs: 'ok' | 'late' | 'unknown' | 'none';
  };
};

export type EverythingHealthDeps = {
  /**
   * Resolves when the app has started (webPorts in container.ts), with how to ask its
   * database and read the worker's figures (null where there is no database); rejects if
   * it could not start.
   */
  readonly started: () => Promise<{
    readonly databaseCheck: (() => Promise<boolean>) | null;
    readonly workerFigures?: (() => Promise<WorkerHealthFigures | null>) | null;
  }>;
  /** Waits `ms` and resolves; injected so tests need not wait. Default a timer. */
  readonly wait?: (ms: number) => Promise<void>;
};

const realWait = (ms: number) =>
  new Promise<void>((resolve) => {
    // Never keeps the process alive on its own.
    setTimeout(resolve, ms).unref?.();
  });

const later = (seconds: number | null) => seconds !== null && seconds > jobWaitMaxSeconds;

export async function everythingHealth(
  deps: EverythingHealthDeps,
): Promise<{ httpStatus: 200 | 503; body: EverythingHealth }> {
  let website: EverythingHealth['checks']['website'] = 'ok';
  let database: EverythingHealth['checks']['database'] = 'failed';
  let worker: EverythingHealth['checks']['worker'] = 'unknown';
  let jobs: EverythingHealth['checks']['jobs'] = 'unknown';
  try {
    const { databaseCheck, workerFigures } = await deps.started();
    const wait = deps.wait ?? realWait;
    if (databaseCheck === null) {
      database = 'none';
    } else {
      const timedOut = wait(databaseAnswerMs).then(() => false);
      const answered = await Promise.race([databaseCheck().catch(() => false), timedOut]);
      database = answered ? 'ok' : 'failed';
    }
    if (workerFigures === undefined || workerFigures === null) {
      worker = jobs = database === 'none' ? 'none' : 'unknown';
    } else if (database === 'ok') {
      const timedOut = wait(databaseAnswerMs).then(() => null);
      const figures = await Promise.race([workerFigures().catch(() => null), timedOut]);
      if (figures !== null) {
        worker =
          figures.secondsSinceBeat !== null && figures.secondsSinceBeat <= workerBeatMaxAgeSeconds
            ? 'ok'
            : 'late';
        jobs =
          later(figures.oldestWaitingSeconds) || later(figures.queueOldestWaitingSeconds)
            ? 'late'
            : 'ok';
      }
    }
  } catch {
    website = 'failed';
  }
  const well = (check: string) => check === 'ok' || check === 'none';
  const ok = website === 'ok' && well(database) && well(worker) && well(jobs);
  return {
    httpStatus: ok ? 200 : 503,
    body: { status: ok ? 'ok' : 'down', checks: { website, database, worker, jobs } },
  };
}
