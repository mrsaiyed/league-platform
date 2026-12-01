// Records the email one job sent, in the scope's league (0049, step 2.137): one row per
// job, so a job run twice records one delivery, moved to its newest email. A row that
// already bounced or met a complaint is never moved back by the job run again (fix 1, L5).
// `blockedFor` set records that it was not sent, and which block stopped it. Returns its id.
import type { EmailBlock } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from './email-address-key.ts';

export async function insertEmailDelivery(
  scope: LeagueScope,
  delivery: {
    readonly jobId: string;
    readonly invitationId: string;
    readonly address: string;
    readonly serviceMessageId: string | null;
    readonly blockedFor?: EmailBlock;
  },
): Promise<string> {
  const db = transactionOf(scope);
  const blockedFor = delivery.serviceMessageId === null ? (delivery.blockedFor ?? 'bounced') : null;
  const status = blockedFor === null ? 'sent' : 'blocked';
  const row = await db
    .insertInto('email_deliveries')
    .values({
      league_id: scope.leagueId,
      job_id: delivery.jobId,
      kind: 'invitation',
      invitation_id: delivery.invitationId,
      address_key: emailAddressKey(delivery.address),
      service_message_id: delivery.serviceMessageId,
      status,
      blocked_for: blockedFor,
    })
    .onConflict((conflict) =>
      conflict
        .columns(['league_id', 'job_id'])
        .doUpdateSet({
          address_key: emailAddressKey(delivery.address),
          service_message_id: delivery.serviceMessageId,
          status,
          blocked_for: blockedFor,
          status_at: null,
        })
        .where('email_deliveries.status', 'not in', ['bounced', 'complained']),
    )
    .returning('id')
    .executeTakeFirst();
  if (row !== undefined) return row.id;
  const kept = await db
    .selectFrom('email_deliveries')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('job_id', '=', delivery.jobId)
    .executeTakeFirstOrThrow();
  return kept.id;
}
