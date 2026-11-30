// "Delete my account" on the account page (O-11, step 2.133 part 2): the access module's
// own command (deleteMyAccount), the account from the session's cookie (T-23), never from
// the form. Asked first ("ask"), it names the leagues that refuse it and the deleted ones
// whose 30 days it ends (S-150), and asks nothing else; confirmed with the password typed
// again (T-70, as deleting a league does, T-625), it erases the account, ends its user at
// the sign-in service (or leaves that to the worker, T-695), and signs this device out. An account with no password (Google)
// keeps the password-again rule: signed in within the hour, else the password-again
// screen first, and nothing is erased. The erasure's transaction is run once more when the
// database ended it to break a deadlock (T-720), and a second is answered `changed-at-once`;
// the password is not checked again.
import {
  deleteMyAccount,
  previewMyAccountDeletion,
  type OwnAccountStore,
  type OwnedLeague,
  type PasswordAgainAnswer,
} from '@srleagues/core';
import type { SessionIdentity } from '@srleagues/providers';
import type { Result } from '@srleagues/core';
import type { OnceMoreOnDeadlock } from '../admin-access.ts';
import type { IdentifyError } from '../context.ts';
import { clearSessionCookies, cookieNames } from './cookies.ts';
import type { Visit } from './device.ts';
import { checkTypedPassword, endSessionIn, type FlowDeps } from './flows.ts';
import { passwordAgainAddress } from './password-again.ts';

export type DeleteOwnAccountDeps = FlowDeps & {
  readonly ownAccount: OwnAccountStore;
  /** The net under the erasure's transaction (T-720): WebPorts.onceMoreOnDeadlock. */
  readonly onceMoreOnDeadlock: OnceMoreOnDeadlock;
  /** Our account for the session (WebPorts.identify). */
  readonly identify: (accessToken: string) => Promise<Result<SessionIdentity, IdentifyError>>;
  readonly newRequestId: () => string;
  /** A line for whoever puts it right, with no name or address in it (T-86). */
  readonly warn: (message: string) => void;
};

/** What asking came to. */
export type DeleteOwnAccountAnswer =
  | { readonly kind: 'sign-in-again' }
  | { readonly kind: 'password-again'; readonly to: string }
  | { readonly kind: 'owns-a-league'; readonly leagues: readonly OwnedLeague[] }
  /** Nothing refuses it: before confirming, the deleted leagues whose 30 days it ends. */
  | { readonly kind: 'ready'; readonly endsRestore: readonly OwnedLeague[] }
  | { readonly kind: 'wrong-password' }
  | { readonly kind: 'too-many-attempts'; readonly retryAfterSeconds: number }
  /** The erasure met a deadlock twice (T-720): nothing was erased; try again. */
  | { readonly kind: 'changed-at-once' }
  /** Erased, and this device signed out. */
  | { readonly kind: 'deleted' };

export async function deleteOwnAccount(
  step: 'ask' | 'confirm',
  password: string,
  visit: Visit,
  deps: DeleteOwnAccountDeps,
  back: string,
): Promise<DeleteOwnAccountAnswer> {
  const accessToken = visit.jar.get(cookieNames.session);
  if (accessToken === undefined) return { kind: 'sign-in-again' };
  const ours = await deps.identify(accessToken);
  if (!ours.ok) return { kind: 'sign-in-again' };
  const account = ours.value;
  const context = { accountId: account.accountId.toLowerCase(), requestId: deps.newRequestId() };

  if (step === 'ask') {
    const previewed = await previewMyAccountDeletion(context, deps);
    if (!previewed.ok) return { kind: 'sign-in-again' };
    const owned = previewed.value;
    return owned.running.length > 0
      ? { kind: 'owns-a-league', leagues: owned.running }
      : { kind: 'ready', endsRestore: owned.restorable };
  }

  // Read before the erasure: the sign-in service's user goes with it.
  const user = await deps.signIn.identify({ accessToken });
  if (!user.ok) return { kind: 'sign-in-again' };
  let sendTo: string | null = null;
  const withinTheHour = (): PasswordAgainAnswer => {
    sendTo = passwordAgainAddress(account, back, deps.now());
    return sendTo === null ? { kind: 'confirmed' } : { kind: 'no-password' };
  };
  // A deadlock rolls the erasure's transaction back whole, so only it runs again (T-720).
  const ownAccount: OwnAccountStore = {
    ownedLeagues: (accountId) => deps.ownAccount.ownedLeagues(accountId),
    erase: async (accountId) => {
      const erased = await deps.onceMoreOnDeadlock(() => deps.ownAccount.erase(accountId));
      if (erased !== 'changed-at-once') return erased;
      throw new ChangedAtOnce();
    },
  };
  const deleted = await erasedUnlessChangedAtOnce(() =>
    deleteMyAccount(
      context,
      { password },
      {
        ownAccount,
        passwordAgain: async (typed) => {
          if (!account.hasPassword) return withinTheHour();
          const checked = await checkTypedPassword(typed, visit, deps);
          return checked.kind === 'no-password' ? withinTheHour() : checked;
        },
        removeSignInUser: async () => {
          const removed = await deps.signIn.removeUser({ userId: user.value.accountId });
          return removed.ok;
        },
      },
    ),
  );
  if (deleted === 'changed-at-once') return { kind: 'changed-at-once' };
  if (!deleted.ok) {
    const error = deleted.error;
    if (error.code === 'owns-a-league') return { kind: 'owns-a-league', leagues: error.leagues };
    if (error.code === 'too-many-attempts') {
      return { kind: 'too-many-attempts', retryAfterSeconds: error.retryAfterSeconds };
    }
    if (error.code === 'wrong-password' || error.code === 'invalid-input') {
      return { kind: 'wrong-password' };
    }
    if (error.code === 'no-password' && sendTo !== null)
      return { kind: 'password-again', to: sendTo };
    return { kind: 'sign-in-again' };
  }
  // Our erasure stands, and it queued the service's user for the worker to remove (T-695).
  if (!deleted.value.signInUserRemoved) deps.warn('erased_account_sign_in_user_not_removed');
  await signOutAfterErasure(visit, deps);
  return { kind: 'deleted' };
}

/** Thrown out of the erasure after a second deadlock, and caught only here. */
class ChangedAtOnce extends Error {}

async function erasedUnlessChangedAtOnce<T>(run: () => Promise<T>): Promise<T | 'changed-at-once'> {
  try {
    return await run();
  } catch (thrown) {
    if (thrown instanceof ChangedAtOnce) return 'changed-at-once';
    throw thrown;
  }
}

/**
 * Erased, this device is signed out whatever the service answers (T-695): a sign-out that
 * fails or throws, signing in shut included, still clears this device's cookies, and the
 * person sees the deleted page, not an error.
 */
async function signOutAfterErasure(visit: Visit, deps: DeleteOwnAccountDeps): Promise<void> {
  try {
    await endSessionIn(visit.jar, deps);
  } catch {
    deps.warn('erased_account_sign_out_failed');
    clearSessionCookies(visit.jar);
    visit.jar.delete(cookieNames.flow);
    visit.jar.delete(cookieNames.typed);
  }
}
