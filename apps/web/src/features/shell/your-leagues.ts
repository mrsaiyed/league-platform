// "Your leagues" in the admin (step 2.292): for an association's office that runs a league
// per sport and level, the way from one league's admin to another's without going back to
// the account page. Only the leagues core's myLeagues listed for the session's own account
// reach it (signed-in-leagues.ts), so it can never name a league the person has no role in.
import { leagueUrl, type AdminArea, type LeagueStatus, type MyLeague } from '@srleagues/core';

/** One league in the list: where it opens, and whether it is the one the page is in. */
export type YourLeagueEntry = {
  readonly leagueId: string;
  readonly name: string;
  readonly href: string;
  readonly current: boolean;
  /** Its sports, for the muted line under its name; null when they could not be read. */
  readonly sports: readonly string[] | null;
  /** Its state: the line says it when it is not published. */
  readonly status: LeagueStatus;
};

/**
 * Where each of the person's leagues opens from a page of the admin in `area` (null for
 * the admin's home or a page of no area): the same area in that league when the person may
 * open it there, else that league's admin home; a league where they run nothing (a coach, a
 * player) opens its public home. Nothing at all for someone with one league or none, who
 * has nowhere to move to.
 */
export function yourLeagueEntries(
  leagues: readonly (MyLeague & { readonly sports: readonly string[] | null })[],
  currentLeagueId: string,
  area: AdminArea | null,
): readonly YourLeagueEntry[] {
  if (leagues.length < 2) return [];
  return leagues.map((league) => ({
    leagueId: league.leagueId,
    name: league.name,
    current: league.leagueId === currentLeagueId,
    sports: league.sports,
    status: league.status,
    href:
      league.adminAreas.length === 0
        ? leagueUrl(league, 'home')
        : area !== null && league.adminAreas.includes(area)
          ? leagueUrl(league, 'admin-area', { area })
          : leagueUrl(league, 'admin'),
  }));
}
