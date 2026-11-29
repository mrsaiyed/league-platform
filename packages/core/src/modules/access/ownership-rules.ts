// Who may take part in handing a league over (O-7, step 2.133 part 3). The owner offers
// and withdraws (`league.transfer_ownership`, the owner's alone); only the admin the open
// offer names answers it, and only while they are an admin of the whole league (O-7:
// "another admin"). Each command checks again under the league row's lock (T-708).
import type { CommandContext } from '../../command/index.ts';
import type { Grant, OwnershipTx } from './ports.ts';

/** The account's admin grants over the whole league, in force. */
export function leagueAdminGrants(grants: readonly Grant[]): readonly Grant[] {
  return grants.filter(
    (grant) => grant.role === 'admin' && grant.scope.type === 'league' && grant.revokedAt === null,
  );
}

/** Whether the account is an admin of the whole league now. */
export async function isLeagueAdmin(tx: OwnershipTx, accountId: string): Promise<boolean> {
  return leagueAdminGrants(await tx.access.activeGrantsOf(accountId)).length > 0;
}

/** The signed-in person is the one the league's open offer names. */
export async function mayAnswerOwnershipOffer(
  context: CommandContext,
  tx: OwnershipTx,
): Promise<boolean> {
  if (context.accountId === null) return false;
  const now = await tx.ownership.lockOwnership();
  return now?.offer?.toAccountId === context.accountId;
}
