// League settings → Delete the league (step 2.133 part 1, O-10): the owner deletes a
// league that has been used, on the leagues module's own command (leagues.delete), which
// checks `league.delete` (the owner only, O-7) fresh in its transaction (T-75). Who asks
// and which league come from the session and the address (T-23), never the form.
//
// Deleting is one of the few dangerous actions that want the password again (T-70): the
// session must have proved itself in the last hour, else the person is sent to the
// password-again screen first and comes back to `back`, and nothing is deleted. The
// owner's screen (League settings → Delete this league, T-625) asks for the password and
// the league's name on its own form: deleteLeagueTyped.
import { deleteLeague, mayDeleteLeague, type CommandDeps, type LeaguesTx } from '@srleagues/core';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import type { TypedPasswordCheck } from './sign-in/flows.ts';
import { passwordAgainAddress } from './sign-in/password-again.ts';

/** What asking to delete the league came to: where the person goes next. */
export type DeleteLeagueAnswer =
  | { readonly kind: 'password-again'; readonly to: string }
  | { readonly kind: 'deleted' }
  | { readonly kind: 'refused'; readonly code: string };

/** What the owner's own form came to (T-625): `DeleteLeagueAnswer` or why nothing ran. */
export type DeleteLeagueTypedAnswer =
  | DeleteLeagueAnswer
  | { readonly kind: 'name-differs' }
  | { readonly kind: 'wrong-password' }
  | { readonly kind: 'too-many-attempts'; readonly retryAfterSeconds: number }
  | { readonly kind: 'sign-in-again' };

/** What the Delete screen draws: whether this person may delete, and the name to type. */
export type DeleteLeagueShown = {
  readonly mayDelete: boolean;
  readonly name: string;
  readonly version: number;
  /** A game of the league is being scored right now: the page says deleting stops it. */
  readonly gameLiveNow: boolean;
};

/** Read in one transaction: the owner only (`league.delete`, O-7), the league as it is now. */
export async function readDeleteLeague(
  context: LeagueRequestContext,
  deps: CommandDeps<LeaguesTx>,
): Promise<DeleteLeagueShown | undefined> {
  const command = commandContextOf(context);
  return deps.transaction(command, async (tx) => {
    const league = await tx.leagues.currentLeague();
    if (league === undefined) return undefined;
    return {
      mayDelete: await mayDeleteLeague(command, tx),
      name: league.name,
      version: league.version,
      gameLiveNow: await tx.leagues.hasGameLiveNow(),
    };
  });
}

/**
 * The owner's own form (T-625): the league's name typed exactly (the spaces around it taken
 * off, capitals counted), then the password typed on the form, checked as the
 * password-again screen checks it (T-70), then leagues.delete at the version the screen
 * showed. Someone who may not delete is refused before anything is checked; a wrong name
 * tries no password. An account with no password keeps deleteLeagueAsked's rule: signed in
 * within the hour, else to the password-again screen first.
 */
export async function deleteLeagueTyped(
  context: LeagueRequestContext,
  typed: { readonly version: number; readonly name: string; readonly password: string },
  deps: CommandDeps<LeaguesTx>,
  checkPassword: (password: string) => Promise<TypedPasswordCheck>,
  now: Date,
  back: string,
): Promise<DeleteLeagueTypedAnswer> {
  if (context.account === null) return { kind: 'refused', code: 'not-allowed' };
  const shown = await readDeleteLeague(context, deps);
  if (shown === undefined || !shown.mayDelete) return { kind: 'refused', code: 'not-allowed' };
  if (typed.name.trim() !== shown.name) return { kind: 'name-differs' };
  if (!context.account.hasPassword) {
    return deleteLeagueAsked(context, typed.version, deps, now, back);
  }
  const checked = await checkPassword(typed.password);
  if (checked.kind === 'no-password') {
    return deleteLeagueAsked(context, typed.version, deps, now, back);
  }
  if (checked.kind !== 'confirmed') return checked;
  const deleted = await deleteLeague(commandContextOf(context), { version: typed.version }, deps);
  if (!deleted.ok) return { kind: 'refused', code: deleted.error.code };
  return { kind: 'deleted' };
}

/**
 * Deletes the request's league as the session's account at the version the person saw,
 * once its password was typed again within the hour (T-70).
 */
export async function deleteLeagueAsked(
  context: LeagueRequestContext,
  version: number,
  deps: CommandDeps<LeaguesTx>,
  now: Date,
  back: string,
): Promise<DeleteLeagueAnswer> {
  if (context.account === null) return { kind: 'refused', code: 'not-allowed' };
  const again = passwordAgainAddress(context.account, back, now);
  if (again !== null) return { kind: 'password-again', to: again };
  const deleted = await deleteLeague(commandContextOf(context), { version }, deps);
  if (!deleted.ok) return { kind: 'refused', code: deleted.error.code };
  return { kind: 'deleted' };
}
