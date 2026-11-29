// The worker's log lines (T-196), through the observability logger, which redacts
// everything (T-86). Each line holds ids, fixed words and codes only: a queue fault
// gives its kind and a fixed code, never its message, which may hold an address.
//
// Step 2.209: what goes wrong also goes to the error reporter (ERROR_REPORTS, record
// T-651), scrubbed in front of it: a job that throws, a job that failed for good, and the
// queue losing its database, which is told once when lost and once when back (T-654).
import { errorCodeOf, type JobHandlers, type JobRunLine } from '@srleagues/core';
import type { ErrorReporter, Logger } from '@srleagues/observability';
import { looksLikeLostConnection } from './lost-connection.ts';

const kindOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);

export type QueueDatabaseWatch = {
  /** For the queue's onError: looking for jobs failed, or pg-boss reported a fault. */
  readonly onError: (error: unknown) => void;
  /** For the queue's onPolled: a look at the jobs table worked. */
  readonly onPolled: () => void;
};

/** How long the connection must hold before it is told as back (T-654). */
export const holdBeforeBackMs = 30_000;
/** At most one lost line (and one back line) in this long; other errors, one each. */
export const tellEveryMs = 5 * 60_000;

/**
 * A reporter that never throws at its caller (step 2.209, fix round 1): reporting a fault
 * must never replace it, so a job's own error is what the queue sees.
 */
export function safeReporter(reporter: ErrorReporter): ErrorReporter {
  return {
    capture: (error, context) => {
      try {
        reporter.capture(error, context);
      } catch {
        // The fault being told stands; the reporter's own fault is dropped.
      }
    },
  };
}

/**
 * The queue's hold on its database, told as a change of state (step 2.209, record T-654).
 * Only an error that looks like a lost connection (lost-connection.ts) counts; any other
 * queue error is told as itself (`worker.queue_error`), at most once in five minutes for
 * each kind and code, with how many were not told. A loss writes one line and one report
 * at its first error; the line saying it is back is written only once the connection has
 * held for 30 s, with how long it was lost, how many looks failed and how many times it
 * came and went (`flaps`) in between. At most one lost line in five minutes: a loss inside
 * that time is told when the five minutes are up, if it is still lost, and otherwise only
 * counted into the next back line. `now` is the clock, in ms (a fake one in tests).
 */
export function queueDatabaseWatch(deps: {
  readonly logger: Logger;
  readonly reporter: ErrorReporter;
  readonly now: () => number;
}): QueueDatabaseWatch {
  const reporter = safeReporter(deps.reporter);
  let lostAt: number | null = null;
  let told = false;
  let goodSince: number | null = null;
  let failedLooks = 0;
  let flaps = 0;
  let lastToldAt: number | null = null;
  const others = new Map<string, { at: number; untold: number }>();

  const tellOther = (error: unknown, at: number) => {
    const errorCode = errorCodeOf(error);
    const key = `${kindOf(error)}:${errorCode}`;
    const seen = others.get(key);
    if (seen !== undefined && at - seen.at < tellEveryMs) {
      seen.untold += 1;
      return;
    }
    others.set(key, { at, untold: 0 });
    deps.logger.error('worker.queue_error', {
      kind: kindOf(error),
      errorCode,
      untold: seen?.untold ?? 0,
    });
    reporter.capture(error, { tags: { program: 'worker', what: 'queue_error' } });
  };

  return {
    onError: (error) => {
      const at = deps.now();
      if (!looksLikeLostConnection(error)) {
        tellOther(error, at);
        return;
      }
      failedLooks += 1;
      if (lostAt === null) lostAt = at;
      else if (goodSince !== null) flaps += 1;
      goodSince = null;
      if (told || (lastToldAt !== null && at - lastToldAt < tellEveryMs)) return;
      told = true;
      lastToldAt = at;
      deps.logger.error('worker.queue_lost_database', {
        kind: kindOf(error),
        errorCode: errorCodeOf(error),
      });
      reporter.capture(error, { tags: { program: 'worker', what: 'queue_lost_database' } });
    },
    onPolled: () => {
      if (lostAt === null) return;
      const at = deps.now();
      if (goodSince === null) {
        goodSince = at;
        return;
      }
      if (at - goodSince < holdBeforeBackMs) return;
      if (told) {
        deps.logger.info('worker.queue_database_back', {
          lostForMs: Math.max(0, goodSince - lostAt),
          failedLooks,
          flaps,
        });
        failedLooks = 0;
        flaps = 0;
      } else {
        // A loss inside the five minutes that came back untold: counted into the next back line.
        flaps += 1;
      }
      lostAt = null;
      told = false;
      goodSince = null;
    },
  };
}

/** Thrown into the reporter, never by a job: the job named ran out of tries. */
export class JobFailedForGood extends Error {
  constructor(type: string, errorCode: string) {
    super(`job ${type} failed for good (${errorCode})`);
    this.name = 'JobFailedForGood';
  }
}

/**
 * For the queue's log: what became of each job; a failed job at error level, a retry at
 * warn. A job that failed for good is also reported (step 2.209).
 */
export function jobLogger(logger: Logger, given?: ErrorReporter): (line: JobRunLine) => void {
  const reporter = given === undefined ? undefined : safeReporter(given);
  return (line) => {
    const level = line.outcome === 'failed' ? 'error' : line.outcome === 'retry' ? 'warn' : 'info';
    logger[level]('worker.job', {
      jobId: line.jobId,
      type: line.type,
      leagueId: line.leagueId,
      attempt: line.attempt,
      outcome: line.outcome,
      ...(line.errorCode === undefined ? {} : { errorCode: line.errorCode }),
    });
    if (line.outcome === 'failed' && reporter !== undefined) {
      reporter.capture(new JobFailedForGood(line.type, line.errorCode ?? 'unexpected'), {
        leagueId: line.leagueId,
        tags: { program: 'worker', jobId: line.jobId, jobType: line.type },
      });
    }
  };
}

/**
 * Each handler, reporting what it throws before the queue sees it (step 2.209): the one
 * place job errors are reported, so no job handler carries reporting of its own. The
 * error is thrown on unchanged, so the queue still retries or fails the job as before; a
 * reporter that throws is never allowed to replace it (safeReporter).
 */
export function reportingHandlers(handlers: JobHandlers, given: ErrorReporter): JobHandlers {
  const reporter = safeReporter(given);
  return Object.fromEntries(
    Object.entries(handlers).map(([type, handler]) => [
      type,
      async (job: Parameters<typeof handler>[0]) => {
        try {
          await handler(job);
        } catch (error) {
          reporter.capture(error, {
            leagueId: job.leagueId,
            tags: { program: 'worker', jobId: job.id, jobType: type, attempt: String(job.attempt) },
          });
          throw error;
        }
      },
    ]),
  );
}
