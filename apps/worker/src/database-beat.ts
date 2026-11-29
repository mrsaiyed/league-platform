// The worker's beat in the database (step 2.209 part 2, T-680): the website's health
// answer reads it, so one outside check covers both programs. After each look at the
// jobs table that worked, the worker records a beat, at most once in 15 seconds and
// never two at once; the database also writes at most once in 15 seconds
// (public.record_worker_beat, 0040). A beat that could not be written is told once, in
// fixed words, until one is written again: the next look tries again. Nothing personal.
import type { Logger } from '@srleagues/observability';

/** The least time between two beats the worker writes. */
export const databaseBeatEveryMs = 15_000;

export type DatabaseBeatOptions = {
  /** Writes one beat (packages/database's recordWorkerBeat on the worker's database). */
  readonly record: () => Promise<void>;
  readonly logger: Logger;
  /** Milliseconds; injected so tests are exact. Default Date.now. */
  readonly now?: () => number;
};

export type DatabaseBeat = {
  /** Called after each look that worked: writes a beat if 15 s have passed. */
  readonly beat: () => void;
  /** Writes no more beats and waits for one being written. */
  readonly stop: () => Promise<void>;
};

export function createDatabaseBeat(options: DatabaseBeatOptions): DatabaseBeat {
  const now = options.now ?? Date.now;
  let last: number | null = null;
  let writing: Promise<void> | null = null;
  let failing = false;
  let stopped = false;
  return {
    beat: () => {
      if (stopped || writing !== null) return;
      const at = now();
      if (last !== null && at - last < databaseBeatEveryMs) return;
      writing = options.record().then(
        () => {
          last = at;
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
      await writing;
    },
  };
}
