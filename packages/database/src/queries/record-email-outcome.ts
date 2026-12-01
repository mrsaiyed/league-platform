// Records what the email service said became of one job's email, in the scope's league
// (0049, step 2.137). Only the row of that job AND that message moves, so a callback for
// an older email of the job, or another league's, changes nothing. `delivered` moves only
// a `sent` row; a bounce or a complaint moves a `sent` or `delivered` row and blocks the
// address by its key. A bounce or complaint is never overwritten: the same callback twice
// records once. A row whose key was emptied by an erasure records its outcome and blocks
// nothing.
import { sql } from 'kysely';
import type { EmailOutcome, EmailOutcomeRecorded } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function recordEmailOutcomeRow(
  scope: LeagueScope,
  callback: {
    readonly jobId: string;
    readonly serviceMessageId: string;
    readonly outcome: EmailOutcome;
  },
): Promise<EmailOutcomeRecorded> {
  const db = transactionOf(scope);
  const from = callback.outcome === 'delivered' ? ['sent'] : ['sent', 'delivered'];
  const moved = await db
    .updateTable('email_deliveries')
    .set({ status: callback.outcome, status_at: sql<string>`now()` })
    .where('league_id', '=', scope.leagueId)
    .where('job_id', '=', callback.jobId)
    .where('service_message_id', '=', callback.serviceMessageId)
    .where('status', 'in', from)
    .returning('address_key')
    .executeTakeFirst();
  if (moved !== undefined) {
    // An erased account's rows hold no key (0049's `erase_account`): the outcome is still
    // recorded, and there is no address left to block.
    if (callback.outcome !== 'delivered' && moved.address_key !== null) {
      await sql`select public.block_email_address(${moved.address_key}, ${callback.outcome})`.execute(
        db,
      );
    }
    return 'recorded';
  }
  const known = await db
    .selectFrom('email_deliveries')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('job_id', '=', callback.jobId)
    .where('service_message_id', '=', callback.serviceMessageId)
    .executeTakeFirst();
  return known === undefined ? 'unknown' : 'unchanged';
}
