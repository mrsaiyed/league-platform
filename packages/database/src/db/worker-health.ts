// The worker's beat and the jobs waiting (step 2.209 part 2, record 053, T-142, 0040).
// The worker moves its beat (recordWorkerBeat); the website's health answer reads three
// figures (workerHealthFigures). Both run an owner-run function in a transaction with no
// league and no account set, as the app's restricted role, so neither reads a league's
// rows: the figures are a time, two ages and a count, never a job's id, type or league.
// A fault is answered null (the read) or thrown as a fixed sentence (the beat), never the
// driver's message, which may hold the address.
import { sql } from 'kysely';
import type { DatabaseHandle } from './database-handle.ts';
import { transactionOf } from './transaction-scope.ts';
import { withTransaction } from './with-transaction.ts';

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
};

type FiguresRow = {
  last_beat_at: Date | string | null;
  seconds_since_beat: number | null;
  waiting_jobs: number | null;
  oldest_waiting_seconds: number | null;
};

const isoOf = (value: Date | string | null): string | null => {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const wholeOrNull = (value: number | null): number | null =>
  value === null ? null : Number.isInteger(Number(value)) ? Number(value) : null;

/** The three figures, or null when the database could not be read. */
export async function workerHealthFigures(db: DatabaseHandle): Promise<WorkerHealthFigures | null> {
  try {
    const answer = await withTransaction(db, {}, (scope) =>
      sql<FiguresRow>`select last_beat_at, seconds_since_beat, waiting_jobs, oldest_waiting_seconds
        from public.worker_health_figures()`.execute(transactionOf(scope)),
    );
    const row = answer.rows[0];
    if (row === undefined || row.waiting_jobs === null) return null;
    const waitingJobs = wholeOrNull(row.waiting_jobs);
    if (waitingJobs === null) return null;
    return {
      lastBeatAt: isoOf(row.last_beat_at),
      secondsSinceBeat: wholeOrNull(row.seconds_since_beat),
      waitingJobs,
      oldestWaitingSeconds: wholeOrNull(row.oldest_waiting_seconds),
    };
  } catch {
    return null;
  }
}

/** Moves the worker's beat to now; the database writes at most once in 15 seconds. */
export async function recordWorkerBeat(db: DatabaseHandle): Promise<void> {
  try {
    await withTransaction(db, {}, (scope) =>
      sql`select public.record_worker_beat()`.execute(transactionOf(scope)),
    );
  } catch {
    throw new Error('the worker could not record its beat in the database');
  }
}
