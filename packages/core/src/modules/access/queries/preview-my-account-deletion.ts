// What the account page says before "Delete my account" is confirmed (O-11, S-150, step
// 2.133 part 2): each league the account owns that is not deleted, which it must hand
// over (O-7) or delete (O-10) first, and each league it deleted whose 30 days the
// erasure would end. Read in one transaction for the session's account only.
import { ok, type Result } from '../../../command/index.ts';
import type { OwnAccountContext, OwnAccountStore, OwnedLeagues } from '../own-account.ts';

export async function previewMyAccountDeletion(
  context: OwnAccountContext,
  deps: { readonly ownAccount: OwnAccountStore },
): Promise<Result<OwnedLeagues, never>> {
  return ok(await deps.ownAccount.ownedLeagues(context.accountId));
}
