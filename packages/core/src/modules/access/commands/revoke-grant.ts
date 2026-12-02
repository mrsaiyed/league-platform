// Removes someone's access (P4 §4): the grant ends now and every command after this
// one reads it as gone (T-75). The row stays, with who ended it, so the history of
// who could do what stays true. The owner is not a grant and cannot be removed here.
//
// Invitations the person sent, which they could no longer send, are cancelled with
// it: removing an admin must not leave their open invitations able to bring people
// in. (Accepting checks the sender again too, as a second guard.) An open offer of the
// league to an admin whose access is removed ends too (T-715). Works in an
// archived or suspended league: removing access must always be possible.
//
// Someone left with no way to score a program's games is taken off that program's games
// they were to score and gives up any scoring lease they hold on one, as leaving does
// (T-716, step 2.63 fixes B and D, S-271): a removed scorer must not stay assigned to game
// night. Per program: the games of a program they may still score stay theirs.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { roleRevoked } from '../events.ts';
import { accessOfAccount, allows, mayManageGrant, type AccessHolder } from '../policy.ts';
import type { AccessTx } from '../ports.ts';
import { leagueScope, scopeDetails } from '../scopes.ts';

export type RevokeGrantError = { readonly code: 'grant-not-found' | 'grant-already-revoked' };

export type RevokedGrant = {
  readonly grantId: string;
  readonly cancelledInvitations: number;
  /** The games they were assigned to score, now not, at programs they can no longer score (T-716). */
  readonly endedAssignments: number;
  /** The scoring leases they gave up, so another scorer can take over (T-716). */
  readonly endedLeases: number;
};

export const revokeGrant = defineCommand({
  name: 'access.revoke_grant',
  permission: 'access.manage',
  input: z.object({ grantId: z.uuid().transform((id) => id.toLowerCase()) }),
  allowed: (context, input, tx: AccessTx) => mayManageGrant(context, tx, input.grantId),
  run: async ({ context, input, tx, emit }): Promise<Result<RevokedGrant, RevokeGrantError>> => {
    const by = context.accountId;
    if (by === null) throw new Error('access.revoke_grant: nobody is signed in.');
    const grant = await tx.access.findGrant(input.grantId);
    if (grant === undefined) return fail({ code: 'grant-not-found' });
    if (grant.revokedAt !== null) return fail({ code: 'grant-already-revoked' });
    // An offer of the league to an admin whose access ends now ends with it (T-715), and
    // before the grant does. Only a league row holding an offer to them is locked by this
    // (its update's `for no key update`, T-403, T-719), and then before the grant row, as
    // leaving locks it before that person's grants; otherwise the grant row is the first.
    if (grant.role === 'admin' && grant.scope.type === 'league') {
      await tx.access.endOwnershipOfferTo(grant.accountId);
    }
    if (!(await tx.access.revokeGrant(grant.id, by))) {
      return fail({ code: 'grant-already-revoked' });
    }
    // What the person still holds, read after the grant ended.
    const left = await accessOfAccount(tx, grant.accountId);
    let cancelledInvitations = 0;
    for (const invitation of await tx.access.listOpenInvitations()) {
      if (invitation.invitedByAccountId !== grant.accountId) continue;
      if (left !== undefined && allows(left, 'access.manage', invitation.scope)) continue;
      if (await tx.access.cancelInvitation(invitation.id)) cancelledInvitations += 1;
    }
    // Off the games they were to score, and their leases given up, at every program whose
    // games they can no longer score (T-716, S-271); the games of a program they still may
    // score stay theirs, and one who may score the whole league keeps everything.
    const scoring =
      left !== undefined && allows(left, 'games.score', leagueScope)
        ? { assignments: 0, leases: 0 }
        : await tx.access.endScoringOf(grant.accountId, programsStillScored(left));
    const endedAssignments = scoring.assignments;
    const endedLeases = scoring.leases;
    await recordActivity(tx, context, {
      action: 'access.revoke_grant',
      target: { type: 'role_grant', id: grant.id },
      details: {
        role: grant.role,
        ...scopeDetails(grant.scope),
        accountId: grant.accountId,
        cancelledInvitations,
        endedAssignments,
        endedLeases,
      },
    });
    emit({ type: roleRevoked, leagueId: context.leagueId, grantId: grant.id });
    return ok({ grantId: grant.id, cancelledInvitations, endedAssignments, endedLeases });
  },
});

/** The programs whose games what is left still lets the person score (S-271). */
function programsStillScored(left: AccessHolder | undefined): readonly string[] {
  if (left === undefined) return [];
  const programs = new Set<string>();
  for (const held of left.grants) {
    if (held.scope.type !== 'program') continue;
    if (allows(left, 'games.score', { type: 'program', id: held.scope.id })) {
      programs.add(held.scope.id);
    }
  }
  return [...programs];
}
