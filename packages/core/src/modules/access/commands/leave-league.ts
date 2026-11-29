// Leaving a league (R-17, step 2.133 part 3): my access to it ends, my history stays.
// Every grant I hold in it ends now, by me; an offer of the league to me ends; and the
// invitations I sent that are still open are cancelled, as removing someone's access
// cancels theirs (revoke-grant.ts); I am taken off the games I was to score and give up
// any scoring lease I hold, so another scorer takes the game over cleanly (T-716). Nothing else changes: my name stays on everything I
// did and played (R-17: leaving is not erasing). The owner cannot leave: they hand the
// league over (O-7) or delete it (O-10) first. There is no following of a league to end
// yet (no such table exists; S-187). Under the league row's lock (T-708), so leaving and
// accepting an offer of the league cannot cross; the account rows are locked before it
// (T-719), so leaving and erasing the account cannot wait on each other in turn. Logged only when something ended.
// Asking for the password again is the server's (T-70).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { roleRevoked } from '../events.ts';
import { isSignedInHere } from '../policy.ts';
import type { OwnershipTx } from '../ports.ts';

export type LeaveLeagueError = { readonly code: 'owner-cannot-leave' };

export type LeftLeague = {
  readonly endedGrants: number;
  readonly cancelledInvitations: number;
  readonly endedOffer: boolean;
  /** The games they were assigned to score, now not (T-716). */
  readonly endedAssignments: number;
  /** The scoring leases they gave up, so another scorer can take over (T-716). */
  readonly endedLeases: number;
};

export const leaveLeague = defineCommand({
  name: 'access.leave_league',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => isSignedInHere(context, tx),
  run: async ({ context, tx, emit }): Promise<Result<LeftLeague, LeaveLeagueError>> => {
    const accountId = context.accountId;
    if (accountId === null) throw new Error('access.leave_league: nobody is signed in.');
    // The locks in the one order (T-719): the account rows (lockAccounts), then the league row.
    await tx.ownership.lockAccounts();
    const now = await tx.ownership.lockOwnership();
    if (now === undefined) throw new Error('access.leave_league: the league is gone.');
    if (now.ownerAccountId === accountId) return fail({ code: 'owner-cannot-leave' });
    let endedGrants = 0;
    for (const grant of await tx.access.activeGrantsOf(accountId)) {
      if (!(await tx.access.revokeGrant(grant.id, accountId))) continue;
      endedGrants += 1;
      emit({ type: roleRevoked, leagueId: context.leagueId, grantId: grant.id });
    }
    // Off every game they were to score, and their scoring leases given up (T-716).
    const scoring = await tx.ownership.endScoringOf(accountId);
    // Any offer naming them ends, also one read as none because their access ended (T-715).
    const endedOffer = await tx.ownership.endOwnershipOffer(accountId);
    let cancelledInvitations = 0;
    for (const invitation of await tx.access.listOpenInvitations()) {
      if (invitation.invitedByAccountId !== accountId) continue;
      if (await tx.access.cancelInvitation(invitation.id)) cancelledInvitations += 1;
    }
    const endedAssignments = scoring.assignments;
    const endedLeases = scoring.leases;
    const ended = endedGrants + cancelledInvitations + endedAssignments + endedLeases;
    if (ended > 0 || endedOffer) {
      await recordActivity(tx, context, {
        action: 'access.leave_league',
        target: { type: 'league', id: context.leagueId },
        details: { endedGrants, cancelledInvitations, endedOffer, endedAssignments, endedLeases },
      });
    }
    return ok({ endedGrants, cancelledInvitations, endedOffer, endedAssignments, endedLeases });
  },
});
