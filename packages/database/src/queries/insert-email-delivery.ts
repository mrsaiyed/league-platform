// Records the email one job sent, in the scope's league (0049, step 2.137): one row per
// job, so a job run twice records one delivery, moved to its newest email. A row that
// already bounced or met a complaint is never moved back by the job run again (fix 1, L5).
// `blockedFor` set records that it was not sent, and which block stopped it. Returns its id.
import { sql } from 'kysely';
import type { EmailBlock } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from '../db/email-address-key.ts';

export async function insertEmailDelivery(
  scope: LeagueScope,
  delivery: {
    readonly jobId: string;
    readonly invitationId: string;
    readonly address: string | null;
    readonly serviceMessageId: string | null;
    readonly blockedFor?: EmailBlock;
  },
): Promise<string> {
  const db = transactionOf(scope);
  const blockedFor = delivery.serviceMessageId === null ? (delivery.blockedFor ?? 'bounced') : null;
  const status = blockedFor === null ? 'sent' : 'blocked';
  // Null: the invitation was erased or changed while its email was being sent (fix 2, M3).
  const addressKey = delivery.address === null ? null : emailAddressKey(delivery.address);
  // A row that already bounced or met a complaint keeps every column (L5): each one is set
  // to itself, so the one statement always returns the row's id, in this league's row only.
  const kept = sql<boolean>`email_deliveries.status in ('bounced', 'complained')`;
  const keepOr = <T>(column: string, value: T) =>
    sql<T>`case when ${kept} then ${sql.ref(`email_deliveries.${column}`)} else ${value} end`;
  const row = await db
    .insertInto('email_deliveries')
    .values({
      league_id: scope.leagueId,
      job_id: delivery.jobId,
      kind: 'invitation',
      invitation_id: delivery.invitationId,
      address_key: addressKey,
      service_message_id: delivery.serviceMessageId,
      status,
      blocked_for: blockedFor,
    })
    .onConflict((conflict) =>
      conflict.columns(['league_id', 'job_id']).doUpdateSet({
        address_key: keepOr('address_key', addressKey),
        service_message_id: keepOr('service_message_id', delivery.serviceMessageId),
        status: keepOr('status', status),
        blocked_for: keepOr('blocked_for', blockedFor),
        status_at: keepOr<string | null>('status_at', null),
      }),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
