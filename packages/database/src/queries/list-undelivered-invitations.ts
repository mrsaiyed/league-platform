// The scope's league's invitations whose newest email could not be delivered (0049, N-10,
// S-251, step 2.137), with why: it hard-bounced (or was never sent for a bounce block), or
// met a spam complaint (or was never sent for this league's complaint block). Newest by
// when the email was sent (`created_at`), so a late callback for an older email of the
// invitation never hides a newer one. For the Admins page's "could not be delivered".
import type { EmailBlock, UndeliveredInvitation } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

function reasonOf(status: string, blockedFor: string | null): EmailBlock | null {
  const why = status === 'blocked' ? blockedFor : status;
  return why === 'bounced' || why === 'complained' ? why : null;
}

export async function listUndeliveredInvitations(
  scope: LeagueScope,
): Promise<UndeliveredInvitation[]> {
  // Bounded: one invitation's emails, a few tries.
  const rows = await transactionOf(scope)
    .selectFrom('email_deliveries')
    .select(['invitation_id', 'status', 'blocked_for'])
    .distinctOn('invitation_id')
    .where('league_id', '=', scope.leagueId)
    .where('invitation_id', 'is not', null)
    .orderBy('invitation_id')
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .execute();
  return rows.flatMap((row) => {
    const reason = reasonOf(row.status, row.blocked_for);
    return row.invitation_id !== null && reason !== null
      ? [{ invitationId: row.invitation_id, reason }]
      : [];
  });
}
