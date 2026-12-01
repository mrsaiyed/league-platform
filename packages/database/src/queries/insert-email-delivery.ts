// Records the email one job sent, in the scope's league (0049, step 2.137): one row per
// job, so a job run twice records one delivery, moved to its newest email. Returns its id.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from './email-address-key.ts';

export async function insertEmailDelivery(
  scope: LeagueScope,
  delivery: {
    readonly jobId: string;
    readonly invitationId: string;
    readonly address: string;
    readonly serviceMessageId: string | null;
  },
): Promise<string> {
  const status = delivery.serviceMessageId === null ? 'blocked' : 'sent';
  const row = await transactionOf(scope)
    .insertInto('email_deliveries')
    .values({
      league_id: scope.leagueId,
      job_id: delivery.jobId,
      kind: 'invitation',
      invitation_id: delivery.invitationId,
      address_key: emailAddressKey(delivery.address),
      service_message_id: delivery.serviceMessageId,
      status,
    })
    .onConflict((conflict) =>
      conflict.columns(['league_id', 'job_id']).doUpdateSet({
        address_key: emailAddressKey(delivery.address),
        service_message_id: delivery.serviceMessageId,
        status,
        status_at: null,
      }),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
