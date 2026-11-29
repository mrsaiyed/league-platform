// The worker's beat and the jobs waiting (step 2.209 part 2, record 053, T-142, 0040).
// The worker moves its beat (recordWorkerBeat) with pg-boss's own waiting figures; the
// website's address /api/v1/health/everything reads them (workerHealthFigures). The read
// runs an owner-run function as the app's restricted role in a transaction with no league
// and no account set; the beat runs as the worker's own login, which holds queue_owner
// (the only role that may execute record_worker_beat, T-680), never as app_user. Neither
// reads a league's rows: the figures are a time, ages and counts, never a job's id, type
// or league. Each runs in one short transaction with a statement time limit
// (healthReadLimitMs), so one that hangs is cancelled and its connection freed. A fault
// is answered null (the read) or thrown as a fixed sentence (the beat), never the
// driver's message, which may hold the address.
import { sql } from 'kysely';
import { kyselyOf, type DatabaseHandle } from './database-handle.ts';
import { transactionOf } from './transaction-scope.ts';
import { withTransaction } from './with-transaction.ts';

/** How long a beat or a figures read may take in the database, in ms. */
export const healthReadLimitMs = 3_000;

/** What the health answer carries of the worker and its queue. */
export type WorkerHealthFigures = {
  /** When the worker last beat, as an ISO time; null when it never has. */
  readonly lastBeatAt: string | null;
  /** Whole seconds since that beat by the database's own clock; null when none. */
  readonly secondsSinceBeat: number | null;
  /** Jobs waiting whose time has come, across every league. */
  readonly waitingJobs: number;
  /** Whole seconds the oldest of those has been due; null when none waits. */
  readonly oldestWaitingSeconds: number | null;
  /** pg-boss's own jobs waiting and due, as the worker counted them at its last beat. */
  readonly queueWaitingJobs: number | null;
  /** Whole seconds the oldest of those has been due, counted on to now; null when none. */
  readonly queueOldestWaitingSeconds: number | null;
};

/** What the worker writes with its beat of the jobs its queue holds (QueueWaiting). */
export type BeatQueueFigures = {
  readonly waiting: number;
  readonly oldestWaitingSeconds: number | null;
};

type FiguresRow = {
  last_beat_at: Date | string | null;
  seconds_since_beat: number | null;
  waiting_jobs: number | null;
  oldest_waiting_seconds: number | null;
  queue_waiting_jobs: number | null;
  queue_oldest_waiting_seconds: number | null;
};

const isoOf = (value: Date | string | null): string | null => {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const wholeOrNull = (value: number | null): number | null =>
  value === null ? null : Number.isInteger(Number(value)) ? Number(value) : null;

/** The figures, or null when the database could not be read in time. */
export async function workerHealthFigures(db: DatabaseHandle): Promise<WorkerHealthFigures | null> {
  try {
    const answer = await withTransaction(db, {}, async (scope) => {
      const tx = transactionOf(scope);
      await sql.raw(`set local statement_timeout = ${healthReadLimitMs}`).execute(tx);
      return sql<FiguresRow>`select last_beat_at, seconds_since_beat, waiting_jobs,
          oldest_waiting_seconds, queue_waiting_jobs, queue_oldest_waiting_seconds
        from public.worker_health_figures()`.execute(tx);
    });
    const row = answer.rows[0];
    if (row === undefined || row.waiting_jobs === null) return null;
    const waitingJobs = wholeOrNull(row.waiting_jobs);
    if (waitingJobs === null) return null;
    return {
      lastBeatAt: isoOf(row.last_beat_at),
      secondsSinceBeat: wholeOrNull(row.seconds_since_beat),
      waitingJobs,
      oldestWaitingSeconds: wholeOrNull(row.oldest_waiting_seconds),
      queueWaitingJobs: wholeOrNull(row.queue_waiting_jobs),
      queueOldestWaitingSeconds: wholeOrNull(row.queue_oldest_waiting_seconds),
    };
  } catch {
    return null;
  }
}

/**
 * Moves the worker's beat to now with its queue's own figures, as the worker's login
 * (queue_owner; no `set role app_user`, which may not execute it); the database writes at
 * most once in 15 seconds.
 */
export async function recordWorkerBeat(db: DatabaseHandle, queue: BeatQueueFigures): Promise<void> {
  try {
    await kyselyOf(db)
      .transaction()
      .execute(async (trx) => {
        await sql.raw(`set local statement_timeout = ${healthReadLimitMs}`).execute(trx);
        await sql`select public.record_worker_beat(${queue.waiting}::integer,
          ${queue.oldestWaitingSeconds}::integer)`.execute(trx);
      });
  } catch {
    throw new Error('the worker could not record its beat in the database');
  }
}
