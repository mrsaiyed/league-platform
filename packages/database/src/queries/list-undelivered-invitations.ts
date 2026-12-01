// The scope's league's invitations whose newest email could not be delivered (0049, N-10,
// step 2.137): it bounced, met a spam complaint, or was never sent because the address is
// blocked. Ids only, for the Admins page's "could not be delivered".
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listUndeliveredInvitations(scope: LeagueScope): Promise<string[]> {
  const rows = await transactionOf(scope)
    .selectFrom('email_deliveries')
    .select(['invitation_id', 'status'])
    .distinctOn('invitation_id')
    .where('league_id', '=', scope.leagueId)
    .where('invitation_id', 'is not', null)
    .orderBy('invitation_id')
    .orderBy('updated_at', 'desc')
    .orderBy('id', 'desc')
    .execute();
  return rows.flatMap((row) =>
    row.invitation_id !== null && ['bounced', 'complained', 'blocked'].includes(row.status)
      ? [row.invitation_id]
      : [],
  );
}
