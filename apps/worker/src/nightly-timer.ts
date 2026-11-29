// The worker's nightly timer (T7 §2, step 2.91, T-568). Once a night, at NIGHTLY_RUN_AT
// (HH:MM in UTC), it lists every league outside the fence and queues one `bin.empty`
// job per league, each in its own league's transaction (T-63), and then runs
// `sessions.tidy`, the sign-in store's housekeeping. It is a timer inside the worker,
// not a queued job: the jobs table holds a league's jobs only, and sessions.tidy belongs
// to no league. Each night's job is keyed by that night's date (nightlyBinEmptyJob), so
// the timer firing twice, a restart that night or a second worker queues it once.
//
// One league that cannot be queued, or a tidy that fails, is logged by a fixed code and
// does not stop the rest: the next night tries again. The clock and the timer are given,
// so a test says what time it is and when the timer fires.
import { errorCodeOf } from '@srleagues/core';
import type { Logger } from '@srleagues/observability';

export type NightlyWork = {
  /** Every league's id (league_ids_for_nightly_jobs, 0037). */
  readonly listLeagueIds: () => Promise<readonly string[]>;
  /** Queues the league's bin.empty job for the night `now` falls in, once. */
  readonly queueBinEmpty: (leagueId: string, now: Date) => Promise<void>;
  /** The sign-in store's housekeeping; the database's own clock decides what is old. */
  readonly tidySessions: (now: Date) => Promise<void>;
};

export type NightlyResult = { readonly queued: number; readonly failed: number };

const dayMs = 24 * 60 * 60 * 1000;

/** The next moment at `at` (HH:MM, UTC) strictly after `now`. */
export function nextNightlyRun(now: Date, at: string): Date {
  const [hours, minutes] = at.split(':').map(Number);
  const next = new Date(now.getTime());
  next.setUTCHours(hours ?? 0, minutes ?? 0, 0, 0);
  return next.getTime() > now.getTime() ? next : new Date(next.getTime() + dayMs);
}

/** One night's work: a job per league, then the sign-in store's tidy. */
export async function runNight(
  work: NightlyWork,
  logger: Logger,
  now: Date,
): Promise<NightlyResult> {
  let queued = 0;
  let failed = 0;
  let leagueIds: readonly string[] = [];
  try {
    leagueIds = await work.listLeagueIds();
  } catch (error) {
    logger.error('worker.nightly_leagues_failed', { errorCode: errorCodeOf(error) });
  }
  for (const leagueId of leagueIds) {
    try {
      await work.queueBinEmpty(leagueId, now);
      queued++;
    } catch (error) {
      failed++;
      logger.error('worker.nightly_queue_failed', { leagueId, errorCode: errorCodeOf(error) });
    }
  }
  try {
    await work.tidySessions(now);
  } catch (error) {
    logger.error('worker.sessions_tidy_failed', { errorCode: errorCodeOf(error) });
  }
  logger.info('worker.nightly_done', { leagues: leagueIds.length, queued, failed });
  return { queued, failed };
}

export type NightlyTimerDeps = {
  readonly at: string;
  readonly work: NightlyWork;
  readonly logger: Logger;
  readonly now: () => Date;
  /** Calls `run` after `ms`; answers a function that cancels it. Default: setTimeout. */
  readonly after?: (ms: number, run: () => void) => () => void;
};

export type NightlyTimer = {
  /** Cancels the next night and waits for a night in hand to finish. */
  readonly stop: () => Promise<void>;
};

const realAfter = (ms: number, run: () => void) => {
  const handle = setTimeout(run, ms);
  // The timer alone never keeps the worker's process alive.
  handle.unref();
  return () => clearTimeout(handle);
};

const hourMs = 60 * 60 * 1000;

/** The UTC date a night is keyed by, as nightlyBinEmptyJob keys it. */
const nightOf = (now: Date) => now.toISOString().slice(0, 10);

/**
 * Starts the timer. It ticks at start, at each NIGHTLY_RUN_AT and at least once an hour
 * between. At each tick, once the day's run time has passed and this timer has not yet
 * run that night, it runs it (2.91 review L2): a worker started, woken or redeployed
 * after the run time still queues the night. Another worker or a restart that already
 * queued it adds nothing (the night's dedupe key, jobs_dedupe_key_once). A night the
 * worker was down for from start to end is not made up; the next night empties the bin
 * of all it holds.
 */
export function startNightlyTimer(deps: NightlyTimerDeps): NightlyTimer {
  const after = deps.after ?? realAfter;
  let cancel: (() => void) | undefined;
  let inHand: Promise<unknown> = Promise.resolve();
  let stopped = false;
  let lastNight: string | undefined;
  const schedule = () => {
    if (stopped) return;
    const now = deps.now();
    const wait = Math.min(nextNightlyRun(now, deps.at).getTime() - now.getTime(), hourMs);
    cancel = after(wait, tick);
  };
  const tick = () => {
    if (stopped) return;
    const now = deps.now();
    const night = nightOf(now);
    // Today's run time is passed once the next run is tomorrow's.
    const passed = nightOf(nextNightlyRun(now, deps.at)) !== night;
    if (passed && lastNight !== night) {
      lastNight = night;
      inHand = runNight(deps.work, deps.logger, now).finally(schedule);
      return;
    }
    schedule();
  };
  tick();
  return {
    stop: async () => {
      stopped = true;
      cancel?.();
      await inHand;
    },
  };
}
