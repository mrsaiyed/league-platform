// The Admins page (P4 §6): the grants in force and the invitations still open, for
// the whole league or for one program. Whoever manages access there may read it, so
// a program's admin sees their program's people and no one else's. It changes
// nothing, but runs in the same shape as a command, so it has the same permission
// check, transaction and log line (record 014). Accounts are given by id; the page
// reads their names apart, through the narrow function of step 2.92 (listAccessNames).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { hasPermission } from '../policy.ts';
import type { AccessTx, Grant, Invitation } from '../ports.ts';
import { covers, leagueScope, scopeInput } from '../scopes.ts';

export type AccessList = {
  readonly ownerAccountId: string | null;
  readonly grants: readonly Grant[];
  readonly invitations: readonly Invitation[];
  /** Of those invitations, the ones whose newest email could not be delivered (N-10). */
  readonly undeliveredInvitationIds: readonly string[];
  /** Of those, the ones stopped by a spam complaint rather than a hard bounce (S-251). */
  readonly complainedInvitationIds: readonly string[];
};

export const listAccess = defineCommand({
  name: 'access.list_access',
  permission: 'access.manage',
  input: z.object({ scope: scopeInput.default(leagueScope) }),
  allowed: (context, input, tx: AccessTx) =>
    hasPermission(context, tx, 'access.manage', input.scope),
  run: async ({ input, tx }): Promise<Result<AccessList, never>> => {
    const within = (item: Grant | Invitation) => covers(input.scope, item.scope);
    const invitations = (await tx.access.listOpenInvitations()).filter(within);
    const undelivered = new Map(
      (await tx.access.listUndeliveredInvitations()).map((u) => [u.invitationId, u.reason]),
    );
    const ids = invitations.map((i) => i.id);
    return ok({
      ownerAccountId: (await tx.access.ownerAccountId()) ?? null,
      grants: (await tx.access.listGrants()).filter(within),
      invitations,
      undeliveredInvitationIds: ids.filter((id) => undelivered.has(id)),
      complainedInvitationIds: ids.filter((id) => undelivered.get(id) === 'complained'),
    });
  },
});
