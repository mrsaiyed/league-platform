// Re-sends an invitation (P4 §4), pending or expired: the full time again, and a
// new email whose link the worker makes as it sends. The old link stops working at
// once, so a link sent to the wrong place can be replaced (T-226).
//
// The offer must still stand: if the person who sent it can no longer give that role
// there (or it has no sender), re-sending is refused with `invitation-withdrawn`, the
// code accepting gives, and whoever wants it sent invites afresh, as themselves
// (record 014). Re-sending never changes who the invitation is from. An invitation whose
// email hard-bounced has that block lifted for the new email (S-251).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { invitationLifetimeDays, invitationEmailJob } from '../access-values.ts';
import { newInvitationToken } from '../invitation-token.ts';
import { isOpenForNewPeople, mayManageInvitation, senderStillMay } from '../policy.ts';
import type { AccessTx } from '../ports.ts';
import { scopeDetails } from '../scopes.ts';

export type InvitationClosedError = {
  readonly code:
    | 'invitation-not-found'
    | 'invitation-closed'
    | 'invitation-withdrawn'
    | 'league-read-only';
};

export const resendInvitation = defineCommand({
  name: 'access.resend_invitation',
  permission: 'access.manage',
  input: z.object({ invitationId: z.uuid().transform((id) => id.toLowerCase()) }),
  allowed: (context, input, tx: AccessTx) => mayManageInvitation(context, tx, input.invitationId),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ invitationId: string; expiresAt: string }, InvitationClosedError>> => {
    const found = await tx.access.findInvitation(input.invitationId);
    if (found === undefined) return fail({ code: 'invitation-not-found' });
    if (found.status === 'accepted' || found.status === 'cancelled') {
      return fail({ code: 'invitation-closed' });
    }
    if (!(await isOpenForNewPeople(tx))) return fail({ code: 'league-read-only' });
    if (!(await senderStillMay(tx, found))) return fail({ code: 'invitation-withdrawn' });
    // Its email could not be delivered for a hard bounce: "Send again" lifts that block
    // for this one try (S-251); a second bounce blocks it again. A complaint stays.
    const undelivered = (await tx.access.listUndeliveredInvitations()).find(
      (u) => u.invitationId === found.id,
    );
    if (undelivered?.reason === 'bounced') await tx.access.liftEmailBlock(found.email, 'bounced');
    // No link yet: the email job makes it as it sends (issueInvitationLink, T-226).
    const { tokenHash } = await newInvitationToken();
    const renewed = await tx.access.renewInvitation(found.id, tokenHash, invitationLifetimeDays);
    if (renewed === undefined) return fail({ code: 'invitation-closed' });
    await tx.jobs.enqueue({
      type: invitationEmailJob,
      leagueId: context.leagueId,
      ids: { invitationId: renewed.id },
    });
    await recordActivity(tx, context, {
      action: 'access.resend_invitation',
      target: { type: 'invitation', id: renewed.id },
      details: { role: renewed.role, ...scopeDetails(renewed.scope) },
    });
    return ok({ invitationId: renewed.id, expiresAt: renewed.expiresAt });
  },
});
