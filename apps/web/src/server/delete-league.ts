// League settings → Delete the league (step 2.133 part 1, O-10): the owner deletes a
// league that has been used, on the leagues module's own command (leagues.delete), which
// checks `league.delete` (the owner only, O-7) fresh in its transaction (T-75). Who asks
// and which league come from the session and the address (T-23), never the form.
//
// Deleting is one of the few dangerous actions that want the password again (T-70): the
// session must have proved itself in the last hour, else the person is sent to the
// password-again screen first and comes back to `back`, and nothing is deleted. The
// screen that calls this is a later part of the step (its page-step rows with it).
import { deleteLeague, type CommandDeps, type LeaguesTx } from '@srleagues/core';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import { passwordAgainAddress } from './sign-in/password-again.ts';

/** What asking to delete the league came to: where the person goes next. */
export type DeleteLeagueAnswer =
  | { readonly kind: 'password-again'; readonly to: string }
  | { readonly kind: 'deleted' }
  | { readonly kind: 'refused'; readonly code: string };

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
