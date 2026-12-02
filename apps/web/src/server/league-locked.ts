// A league that cannot be changed says so before anyone tries (step 2.167, U-9): an
// archived or suspended league is read-only, so its admin pages draw no form the server
// would refuse (but those that show less, R-26), and a refusal that still happens names
// the league's state instead of "You are not allowed to do that.".
import { readOnlyLeagueStatuses, type LeagueStatus } from '@srleagues/core';
import type { TextKey } from './messages.ts';

/** Whether nothing in the league can be changed now: archived or suspended. */
export function leagueLocked(status: LeagueStatus): boolean {
  return readOnlyLeagueStatuses.includes(status);
}

/** The one sentence under the banner of a locked league's admin pages; null otherwise. */
export function lockedLineKey(status: LeagueStatus): TextKey | null {
  if (!leagueLocked(status)) return null;
  return status === 'archived' ? 'shell.lockedArchived' : 'shell.lockedSuspended';
}

/**
 * The code a refusal is worded by: in a locked league a command refuses a change as not
 * allowed, so the screen says why (`league-archived`, `league-suspended`). Any other
 * refusal, and any refusal in a league that can be changed, keeps its own code.
 */
export function lockedRefusalCode(code: string, status: LeagueStatus): string {
  if (code !== 'not-allowed' || !leagueLocked(status)) return code;
  return status === 'archived' ? 'league-archived' : 'league-suspended';
}

/**
 * The words of a refusal in a locked league, by the same path (`lockedRefusalCode`): an
 * area whose refusals have words of their own ("You cannot change the league's venues.")
 * says the league's state instead when the league is archived or suspended, so none of a
 * locked league's staff meets a refusal worded by their role. Undefined otherwise: the
 * area's own words stand.
 */
export function lockedRefusalKey(code: string, status: LeagueStatus): TextKey | undefined {
  const locked = lockedRefusalCode(code, status);
  if (locked === 'league-archived') return 'error.league-archived';
  if (locked === 'league-suspended') return 'error.league-suspended';
  return undefined;
}
