// Leaving a league (R-17, step 2.133 part 3): my access to it ends, my history stays.
// Every grant I hold in it ends now, by me; an offer of the league to me ends; and the
// invitations I sent that are still open are cancelled, as removing someone's access
// cancels theirs (revoke-grant.ts). Nothing else changes: my name stays on everything I
// did and played (R-17: leaving is not erasing). The owner cannot leave: they hand the
// league over (O-7) or delete it (O-10) first. There is no following of a league to end
// yet (no such table exists; S-187). Under the league row's lock (T-708), so leaving and
// accepting an offer of the league cannot cross. Logged only when something ended.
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
};

export const leaveLeague = defineCommand({
  name: 'access.leave_league',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => isSignedInHere(context, tx),
  run: async ({ context, tx, emit }): Promise<Result<LeftLeague, LeaveLeagueError>> => {
    const accountId = context.accountId;
    if (accountId === null) throw new Error('access.leave_league: nobody is signed in.');
    const now = await tx.ownership.lockOwnership();
    if (now === undefined) throw new Error('access.leave_league: the league is gone.');
    if (now.ownerAccountId === accountId) return fail({ code: 'owner-cannot-leave' });
    let endedGrants = 0;
    for (const grant of await tx.access.activeGrantsOf(accountId)) {
      if (!(await tx.access.revokeGrant(grant.id, accountId))) continue;
      endedGrants += 1;
      emit({ type: roleRevoked, leagueId: context.leagueId, grantId: grant.id });
    }
    const endedOffer =
      now.offer?.toAccountId === accountId && (await tx.ownership.endOwnershipOffer(accountId));
    let cancelledInvitations = 0;
    for (const invitation of await tx.access.listOpenInvitations()) {
      if (invitation.invitedByAccountId !== accountId) continue;
      if (await tx.access.cancelInvitation(invitation.id)) cancelledInvitations += 1;
    }
    if (endedGrants > 0 || endedOffer || cancelledInvitations > 0) {
      await recordActivity(tx, context, {
        action: 'access.leave_league',
        target: { type: 'league', id: context.leagueId },
        details: { endedGrants, cancelledInvitations, endedOffer },
      });
    }
    return ok({ endedGrants, cancelledInvitations, endedOffer });
  },
});
