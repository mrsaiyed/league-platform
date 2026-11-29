// The web app's health check (T8 §7: an outside uptime check calls it every minute).
// It answers two questions: did the app start, and does its database answer now? Startup
// checks every setting and, in staging and production, the database login role, the
// sign-in store and the sign-in service (startup.ts), so a server that answers at all has
// passed them, with one exception: a sign-in service that could not answer at the start
// (down, or a 5xx) lets the website start with signing in shut (step 2.212, T-577). The
// site then serves visitors, so the check still answers "ok", and says `signIn: 'shut'`
// until the service answers "on". This asks the same ports again, which fails if starting failed, and then
// asks the database (packages/database's databaseAnswers), with a time limit, so a
// database that has gone away or hangs shows as "down" within seconds. The made-up
// stand-in has no database: its answer says so. The answer holds no setting, address,
// error message or person (T-86), only fixed words.
//
// Since step 2.209 part 2 one outside check covers both programs (record 053, T-142): the
// answer also carries the worker's last beat, the number of waiting jobs and the age of
// the oldest, read through one owner-run function (packages/database's
// workerHealthFigures), and is 503 when they cannot be read or the last beat is older than
// workerBeatMaxAgeSeconds (T-682). The waiting jobs never make it 503 on their own: the
// alert on them is the outside checker's (T-159, docs/operations/what-is-watched.md).
import type { WorkerHealthFigures } from '@srleagues/database';

export type WebHealth = {
  readonly status: 'ok' | 'down';
  readonly app: 'web';
  readonly checks: {
    readonly startup: 'ok' | 'failed';
    /** 'none' on the made-up stand-in, which has no database; 'failed' also when not started. */
    readonly database: 'ok' | 'failed' | 'none';
    /**
     * The worker's beat: 'late' when older than workerBeatMaxAgeSeconds or never,
     * 'unknown' when it could not be read, 'none' where there is no database.
     */
    readonly worker: 'ok' | 'late' | 'unknown' | 'none';
    /** Whether signing in is open (step 2.212); 'shut' also when not started. Never 503. */
    readonly signIn: 'open' | 'shut';
  };
  /** The worker's three figures as read; null when they were not (no database, a fault). */
  readonly worker: WorkerHealthFigures | null;
  /** When the check ran, as an ISO time. */
  readonly time: string;
};

/** A worker beat older than this many seconds makes the answer 503 (T-682). */
export const workerBeatMaxAgeSeconds = 60;

/** How long the database may take to answer before the check calls it down. */
export const databaseAnswerMs = 3_000;

export type WebHealthDeps = {
  /**
   * Resolves when the app has started (webPorts in container.ts), with how to ask its
   * database (`databaseCheck`, null where there is none); rejects if it could not start.
   */
  readonly started: () => Promise<{
    readonly databaseCheck: (() => Promise<boolean>) | null;
    /**
     * The worker's beat and the waiting jobs (step 2.209 part 2): null when they could not
     * be read. Null or left out where there is no database.
     */
    readonly workerFigures?: (() => Promise<WorkerHealthFigures | null>) | null;
    /** Whether signing in is open (step 2.212); left out, it is. */
    readonly signInOpen?: () => boolean;
  }>;
  /** Milliseconds since the epoch; injected so tests are exact. Default Date.now. */
  readonly now?: () => number;
  /** Waits `ms` and resolves; injected so tests need not wait. Default a timer. */
  readonly wait?: (ms: number) => Promise<void>;
};

const realWait = (ms: number) =>
  new Promise<void>((resolve) => {
    // Never keeps the process alive on its own.
    setTimeout(resolve, ms).unref?.();
  });

export async function webHealth(
  deps: WebHealthDeps,
): Promise<{ httpStatus: 200 | 503; body: WebHealth }> {
  let startup: 'ok' | 'failed' = 'ok';
  let database: 'ok' | 'failed' | 'none' = 'failed';
  let signIn: 'open' | 'shut' = 'shut';
  let worker: 'ok' | 'late' | 'unknown' | 'none' = 'unknown';
  let figures: WorkerHealthFigures | null = null;
  try {
    const { databaseCheck, workerFigures, signInOpen } = await deps.started();
    signIn = (signInOpen?.() ?? true) ? 'open' : 'shut';
    const wait = deps.wait ?? realWait;
    if (databaseCheck === null) {
      database = 'none';
    } else {
      const timedOut = wait(databaseAnswerMs).then(() => false);
      const answered = await Promise.race([databaseCheck().catch(() => false), timedOut]);
      database = answered ? 'ok' : 'failed';
    }
    if (workerFigures === undefined || workerFigures === null) {
      worker = database === 'none' ? 'none' : 'unknown';
    } else if (database === 'ok') {
      const timedOut = wait(databaseAnswerMs).then(() => null);
      figures = await Promise.race([workerFigures().catch(() => null), timedOut]);
      worker =
        figures === null
          ? 'unknown'
          : figures.secondsSinceBeat !== null && figures.secondsSinceBeat <= workerBeatMaxAgeSeconds
            ? 'ok'
            : 'late';
    }
  } catch {
    startup = 'failed';
  }
  const ok = startup === 'ok' && database !== 'failed' && (worker === 'ok' || worker === 'none');
  return {
    httpStatus: ok ? 200 : 503,
    body: {
      status: ok ? 'ok' : 'down',
      app: 'web',
      checks: { startup, database, worker, signIn },
      worker: figures,
      time: new Date((deps.now ?? Date.now)()).toISOString(),
    },
  };
}
