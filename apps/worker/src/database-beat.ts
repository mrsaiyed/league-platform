// The worker's beat in the database (step 2.209 part 2, T-680): the website's address
// /api/v1/health/everything reads it, so one outside check covers both programs. After
// each look at the jobs table that worked, the worker records a beat, with its queue's own
// waiting jobs (pg-boss's, T-681), at most once in 15 seconds and never two at once; the
// database also writes at most once in 15 seconds (public.record_worker_beat, 0040). A
// beat that could not be written, or took longer than beatTimeLimitMs, is told once, in
// fixed words, until one is written again, and the next is tried 15 seconds later, not at
// the next look. Stopping waits at most stopWaitMs for a beat being written. Nothing
// personal.
import type { Logger } from '@srleagues/observability';

/** The least time between two beats the worker tries, after one written or one failed. */
export const databaseBeatEveryMs = 15_000;
/** How long one beat may take before it counts as failed. */
export const beatTimeLimitMs = 3_000;
/** How long `stop` waits for a beat being written. */
export const stopWaitMs = 5_000;

export type DatabaseBeatOptions = {
  /** Writes one beat (the queue's figures, then packages/database's recordWorkerBeat). */
  readonly record: () => Promise<void>;
  readonly logger: Logger;
  /** Milliseconds; injected so tests are exact. Default Date.now. */
  readonly now?: () => number;
  /** Waits `ms` and resolves; injected so tests need not wait. Default a timer. */
  readonly wait?: (ms: number) => Promise<void>;
};

export type DatabaseBeat = {
  /** Called after each look that worked: writes a beat if 15 s have passed. */
  readonly beat: () => void;
  /** Writes no more beats and waits at most stopWaitMs for one being written. */
  readonly stop: () => Promise<void>;
};

const realWait = (ms: number) =>
  new Promise<void>((resolve) => {
    // Never keeps the process alive on its own.
    setTimeout(resolve, ms).unref?.();
  });

export function createDatabaseBeat(options: DatabaseBeatOptions): DatabaseBeat {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? realWait;
  let last: number | null = null;
  let writing: Promise<void> | null = null;
  let failing = false;
  let stopped = false;
  return {
    beat: () => {
      if (stopped || writing !== null) return;
      const at = now();
      if (last !== null && at - last < databaseBeatEveryMs) return;
      // Tried now, written or not: the next try is 15 s on (a refused grant is not retried
      // at every look).
      last = at;
      const timedOut = wait(beatTimeLimitMs).then(() => {
        throw new Error('the beat took too long');
      });
      writing = Promise.race([options.record(), timedOut]).then(
        () => {
          if (failing) options.logger.info('worker.beat_recorded_again', {});
          failing = false;
        },
        () => {
          if (!failing) options.logger.warn('worker.beat_not_recorded', {});
          failing = true;
        },
      );
      void writing.finally(() => {
        writing = null;
      });
    },
    stop: async () => {
      stopped = true;
      if (writing !== null) await Promise.race([writing, wait(stopWaitMs)]);
    },
  };
}
