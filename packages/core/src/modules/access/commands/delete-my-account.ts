// "Delete my account" on the account page (O-11, R-22, step 2.133 part 2, T-692). The
// account is the session's (`context`, never the form). In this order:
// 1. refused, with nothing checked, while it owns a league that is not deleted, naming
//    each one, so the page can say "hand it over or delete it first" (O-11);
// 2. the password typed on the form, checked by the sign-in service exactly as the
//    password-again screen checks it, its wrong guesses counted (T-70, T-625);
// 3. erase_account in one transaction: its profiles no other account manages go (R-22),
//    each league's person linked to one is emptied in place as erasing a person does
//    (step 2.114, T-529), and a league it deleted has its 30 days ended (S-150). A
//    hand-over that made it an owner meanwhile refuses it here, naming that league (T-693);
// 4. its user ended at the sign-in service. That comes last: a refusal above leaves the
//    person able to sign in; a service that cannot be reached, refuses or throws leaves
//    our erasure standing, and the answer says so (`signInUserRemoved: false`). The
//    erasure's own transaction queued that removal (T-695), so the worker asks again
//    until the service answers removed or already gone.
import { z } from 'zod';
import { fail, ok, type Result } from '../../../command/index.ts';
import type { OwnAccountContext, OwnAccountDeps, OwnedLeague } from '../own-account.ts';

export type DeleteMyAccountError =
  | { readonly code: 'owns-a-league'; readonly leagues: readonly OwnedLeague[] }
  | { readonly code: 'wrong-password' | 'no-password' | 'sign-in-again' | 'invalid-input' }
  | { readonly code: 'too-many-attempts'; readonly retryAfterSeconds: number };

export type DeletedAccount = {
  /** The deleted leagues whose 30 days this ended (S-150): our staff can no longer put them back. */
  readonly endedRestore: readonly OwnedLeague[];
  readonly signInUserRemoved: boolean;
};

// As long as any password the sign-in services take; the service judges it.
const deleteMyAccountInput = z.object({ password: z.string().max(1024) });

export async function deleteMyAccount(
  context: OwnAccountContext,
  input: unknown,
  deps: OwnAccountDeps,
): Promise<Result<DeletedAccount, DeleteMyAccountError>> {
  const parsed = deleteMyAccountInput.safeParse(input);
  if (!parsed.success) return fail({ code: 'invalid-input' });
  const owned = await deps.ownAccount.ownedLeagues(context.accountId);
  if (owned.running.length > 0) return fail({ code: 'owns-a-league', leagues: owned.running });
  const checked = await deps.passwordAgain(parsed.data.password);
  if (checked.kind !== 'confirmed') {
    if (checked.kind === 'too-many-attempts') {
      return fail({ code: checked.kind, retryAfterSeconds: checked.retryAfterSeconds });
    }
    return fail({ code: checked.kind });
  }
  const erased = await deps.ownAccount.erase(context.accountId);
  if (erased.kind === 'owns-a-league') {
    return fail({ code: 'owns-a-league', leagues: erased.leagues });
  }
  return ok({ endedRestore: erased.endedRestore, signInUserRemoved: await removedAtOnce(deps) });
}

/** The removal tried at once: any failure, a throw included, is the worker's to retry (T-695). */
async function removedAtOnce(deps: OwnAccountDeps): Promise<boolean> {
  try {
    return await deps.removeSignInUser();
  } catch {
    return false;
  }
}
