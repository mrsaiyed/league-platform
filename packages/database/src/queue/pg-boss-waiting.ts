// pg-boss's own waiting jobs (step 2.209 part 2, T-681): on a hosted database a due job is
// handed to pg-boss and is finished as far as the jobs table knows, so a pg-boss that has
// stopped running jobs would not show in the jobs table's figures. The worker's login,
// which holds queue_owner and so reads pg-boss's tables, counts the jobs waiting there whose
// time has come and the oldest one's age, and writes them with its beat (worker-health.ts).
// Counts and an age only: no id, name, league or payload. One short transaction with a
// statement time limit, so a read that hangs is cancelled and its connection freed.
import type { QueueWaiting } from '@srleagues/core';
import { sql } from 'kysely';
import { queueSchema } from '../db/check-queue-schema.ts';
import { kyselyOf, type DatabaseHandle } from '../db/database-handle.ts';
import { healthReadLimitMs } from '../db/worker-health.ts';

type WaitingRow = { waiting: number | string; oldest_seconds: number | string | null };

/** pg-boss's jobs waiting and due, and the oldest one's age; rejects when not read. */
export async function pgBossWaiting(db: DatabaseHandle): Promise<QueueWaiting> {
  const row = await kyselyOf(db)
    .transaction()
    .execute(async (trx) => {
      await sql.raw(`set local statement_timeout = ${healthReadLimitMs}`).execute(trx);
      const { rows } = await sql<WaitingRow>`
        select count(*)::integer as waiting,
          floor(extract(epoch from now() - min(j.start_after)))::integer as oldest_seconds
        from ${sql.table(`${queueSchema}.job`)} j
        where j.state in ('created', 'retry') and j.start_after <= now()`.execute(trx);
      return rows[0];
    });
  const waiting = Number(row?.waiting);
  const oldest = row?.oldest_seconds === null ? null : Number(row?.oldest_seconds);
  if (!Number.isInteger(waiting) || waiting < 0 || (oldest !== null && !Number.isInteger(oldest))) {
    throw new Error('pg-boss’s waiting jobs could not be read');
  }
  return { waiting, oldestWaitingSeconds: oldest === null ? null : Math.max(0, oldest) };
}
