// Handing a league over and leaving it (step 2.133 part 3, O-7, R-17): the password again
// in front of the access module's commands. Offering the league, accepting it and leaving
// it each change who may run the league, so each wants the password again (T-70, T-711):
// typed on the action's own form and checked as the password-again screen checks it, on
// whichever sign-in adapter the app runs (the stand-in or the real one, both behind
// deps.signIn.confirmPassword: checkTypedPassword). An account with no password keeps
// the hour's rule: signed in within the hour, else to the password-again screen first,
// coming back to `back`. Withdrawing an offer and declining one only undo, and ask for no
// password. Who asks and which league come from the session and the address (T-23), never
// the form; who may do each is the command's, checked fresh in its transaction (T-75).
import {
  acceptOwnership,
  declineOwnership,
  leaveLeague,
  listAccess,
  offerOwnership,
  readOwnershipOffer,
  withdrawOwnershipOffer,
  type AcceptedOwnership,
  type LeftLeague,
  type OwnershipOfferShown,
} from '@srleagues/core';
import type { OwnershipPorts } from './admin-access.ts';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import type { TypedPasswordCheck } from './sign-in/flows.ts';
import { passwordAgainAddress } from './sign-in/password-again.ts';

/** What a hand-over action came to: done, refused by the command, or why nothing ran. */
export type OwnershipAnswer<T> =
  | { readonly kind: 'done'; readonly value: T }
  | { readonly kind: 'refused'; readonly code: string }
  | { readonly kind: 'password-again'; readonly to: string }
  | { readonly kind: 'wrong-password' }
  | { readonly kind: 'too-many-attempts'; readonly retryAfterSeconds: number }
  | { readonly kind: 'sign-in-again' }
  /** The database broke a deadlock twice (T-720): nothing changed; try again. */
  | { readonly kind: 'changed-at-once' };

type Ran<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: string } };

/** What the password typed on the form (or the hour's rule) and then `run` came to. */
async function withPasswordAgain<T>(
  context: LeagueRequestContext,
  password: string,
  checkPassword: (password: string) => Promise<TypedPasswordCheck>,
  now: Date,
  back: string,
  deps: OwnershipPorts,
  run: () => Promise<Ran<T>>,
): Promise<OwnershipAnswer<T>> {
  const account = context.account;
  if (account === null) return { kind: 'refused', code: 'not-allowed' };
  const checked: TypedPasswordCheck = account.hasPassword
    ? await checkPassword(password)
    : { kind: 'no-password' };
  if (checked.kind === 'no-password') {
    const again = passwordAgainAddress(account, back, now);
    if (again !== null) return { kind: 'password-again', to: again };
  } else if (checked.kind !== 'confirmed') {
    return checked;
  }
  return answerOf(await deps.onceMoreOnDeadlock(run));
}

/** What a command came to, run once more on a deadlock (T-720). */
function answerOf<T>(result: Ran<T> | 'changed-at-once'): OwnershipAnswer<T> {
  if (result === 'changed-at-once') return { kind: 'changed-at-once' };
  if (!result.ok) return { kind: 'refused', code: result.error.code };
  return { kind: 'done', value: result.value };
}

/** The owner offers the league to another of its admins (O-7), the password typed again. */
export function offerOwnershipTyped(
  context: LeagueRequestContext,
  typed: {
    readonly toAccountId: string;
    readonly ownerStaysAdmin: boolean;
    readonly password: string;
  },
  deps: OwnershipPorts,
  checkPassword: (password: string) => Promise<TypedPasswordCheck>,
  now: Date,
  back: string,
): Promise<OwnershipAnswer<{ toAccountId: string }>> {
  return withPasswordAgain(context, typed.password, checkPassword, now, back, deps, () =>
    offerOwnership(
      commandContextOf(context),
      { toAccountId: typed.toAccountId, ownerStaysAdmin: typed.ownerStaysAdmin },
      deps,
    ),
  );
}

/** The admin the open offer names takes the league (O-7), the password typed again. */
export function acceptOwnershipTyped(
  context: LeagueRequestContext,
  typed: { readonly password: string },
  deps: OwnershipPorts,
  checkPassword: (password: string) => Promise<TypedPasswordCheck>,
  now: Date,
  back: string,
): Promise<OwnershipAnswer<AcceptedOwnership>> {
  return withPasswordAgain(context, typed.password, checkPassword, now, back, deps, () =>
    acceptOwnership(commandContextOf(context), {}, deps),
  );
}

/** I leave the league (R-17): my access ends, my history stays; the password typed again. */
export function leaveLeagueTyped(
  context: LeagueRequestContext,
  typed: { readonly password: string },
  deps: OwnershipPorts,
  checkPassword: (password: string) => Promise<TypedPasswordCheck>,
  now: Date,
  back: string,
): Promise<OwnershipAnswer<LeftLeague>> {
  return withPasswordAgain(context, typed.password, checkPassword, now, back, deps, () =>
    leaveLeague(commandContextOf(context), {}, deps),
  );
}

/** The owner withdraws the open offer (no password: it only undoes). */
export async function withdrawOwnershipOfferAsked(
  context: LeagueRequestContext,
  deps: OwnershipPorts,
): Promise<OwnershipAnswer<{ toAccountId: string }>> {
  return answerOf(
    await deps.onceMoreOnDeadlock(() =>
      withdrawOwnershipOffer(commandContextOf(context), {}, deps),
    ),
  );
}

/** The named admin declines the open offer (no password: nothing moves). */
export async function declineOwnershipAsked(
  context: LeagueRequestContext,
  deps: OwnershipPorts,
): Promise<OwnershipAnswer<unknown>> {
  return answerOf(
    await deps.onceMoreOnDeadlock(() => declineOwnership(commandContextOf(context), {}, deps)),
  );
}

/** What the hand-over page shows the person asking (O-7). */
export type HandOverShown = OwnershipOfferShown & {
  /**
   * For the owner, the league's other admins over the whole league (O-7: "another
   * admin"), in the order of the access list, each once; empty for anyone else.
   */
  readonly admins: readonly string[];
};

/**
 * The hand-over page's read: the open offer (a plain read, never the commands' lock) and,
 * for the owner, whom they may offer the league to. Undefined if the league cannot be read.
 */
export async function readHandOver(
  context: LeagueRequestContext,
  deps: OwnershipPorts,
): Promise<HandOverShown | undefined> {
  const command = commandContextOf(context);
  const shown = await readOwnershipOffer(command, {}, deps);
  if (!shown.ok) return undefined;
  if (!shown.value.isOwner) return { ...shown.value, admins: [] };
  const list = await listAccess(command, {}, deps);
  const admins = list.ok
    ? list.value.grants
        .filter((g) => g.role === 'admin' && g.scope.type === 'league' && g.revokedAt === null)
        .map((g) => g.accountId)
        .filter((id, at, all) => id !== command.accountId && all.indexOf(id) === at)
    : [];
  return { ...shown.value, admins };
}
