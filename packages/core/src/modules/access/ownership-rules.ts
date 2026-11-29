// Who may take part in handing a league over (O-7, step 2.133 part 3). The owner offers
// (`league.transfer_ownership`, the owner's alone). Withdrawing, accepting and declining
// are open to every admin of the whole league, and accepting and declining also to the
// account the open offer names (T-714): each command then answers, under the league row's
// lock (T-708), whether the offer is still open and whether it is theirs to answer
// (`no-open-offer`, `not-the-owner`, `not-the-named-admin`), so a screen left open after
// the offer ended is told that plainly, never "you do not have access".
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

/** The owner, an admin of the whole league, or the account the open offer names (T-714). */
export async function mayAnswerOwnershipOffer(
  context: CommandContext,
  tx: OwnershipTx,
): Promise<boolean> {
  const accountId = context.accountId;
  if (accountId === null) return false;
  if (await isLeagueAdminHere(context, tx)) return true;
  const now = await tx.ownership.readOwnership();
  return now?.offer?.toAccountId === accountId;
}

/** The owner or an admin of the whole league: who may ask to withdraw the offer (T-714). */
export async function isLeagueAdminHere(
  context: CommandContext,
  tx: OwnershipTx,
): Promise<boolean> {
  const accountId = context.accountId;
  if (accountId === null) return false;
  if ((await tx.access.ownerAccountId()) === accountId) return true;
  return isLeagueAdmin(tx, accountId);
}
