// The worker's log lines (T-196), through the observability logger, which redacts
// everything (T-86). Each line holds ids, fixed words and codes only: a queue fault
// gives its kind and a fixed code, never its message, which may hold an address.
//
// Step 2.209: what goes wrong also goes to the error reporter (ERROR_REPORTS, record
// T-651), scrubbed in front of it: a job that throws, a job that failed for good, and the
// queue losing its database, which is told once when lost and once when back.
import { errorCodeOf, type JobHandlers, type JobRunLine } from '@srleagues/core';
import type { ErrorReporter, Logger } from '@srleagues/observability';

const kindOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);

export type QueueDatabaseWatch = {
  /** For the queue's onError: looking for jobs failed (the database or pg-boss unreachable). */
  readonly onError: (error: unknown) => void;
  /** For the queue's onPolled: a look at the jobs table worked. */
  readonly onPolled: () => void;
};

/**
 * The queue's hold on its database, told as a change of state (step 2.209): the first
 * failed look writes one line and one report; the looks that fail after it, one a second
 * or more, write nothing; the first look that works again writes one line saying how long
 * it was lost and how many looks failed. `now` is the clock, in ms (a fake one in tests).
 */
export function queueDatabaseWatch(deps: {
  readonly logger: Logger;
  readonly reporter: ErrorReporter;
  readonly now: () => number;
}): QueueDatabaseWatch {
  let lostAt: number | null = null;
  let failedLooks = 0;
  return {
    onError: (error) => {
      failedLooks += 1;
      if (lostAt !== null) return;
      lostAt = deps.now();
      deps.logger.error('worker.queue_lost_database', {
        kind: kindOf(error),
        errorCode: errorCodeOf(error),
      });
      deps.reporter.capture(error, { tags: { program: 'worker', what: 'queue_lost_database' } });
    },
    onPolled: () => {
      if (lostAt === null) return;
      deps.logger.info('worker.queue_database_back', {
        lostForMs: Math.max(0, deps.now() - lostAt),
        failedLooks,
      });
      lostAt = null;
      failedLooks = 0;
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
export function jobLogger(logger: Logger, reporter?: ErrorReporter): (line: JobRunLine) => void {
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
 * error is thrown on unchanged, so the queue still retries or fails the job as before.
 */
export function reportingHandlers(handlers: JobHandlers, reporter: ErrorReporter): JobHandlers {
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
