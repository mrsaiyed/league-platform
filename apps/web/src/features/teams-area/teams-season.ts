// Which season Admin → Teams works on (step 2.293, T-928). A league of several programs
// (P9 §2.1: a school's boys' and girls' teams, say) has a season per program, each with
// its own teams: the list follows the admin frame's `?season=`, among the seasons whose
// teams this person may manage; with none asked, their current one (the first), and the
// page sends the address on to it when the frame's picker would name another (fix 1). A season asked that is not theirs (another program's, for
// an admin limited to one) is said so, never swapped for another. A team's own page and
// its forms work on the team's own season, read by the teams module (teams.get_team), so
// an admin limited to one program is refused another program's team.
import { leagueUrl, type LeagueAddressee } from '@srleagues/core';
import type { ManagedSeason } from '../../server/admin-teams.ts';

export { formSeasonId, teamWithSeason } from '../../server/admin-team-season.ts';

export type TeamsSeasonChoice =
  /** The season the list shows. */
  | { readonly kind: 'season'; readonly season: ManagedSeason }
  /** A season was asked that is not one of theirs: said so, nothing of it shown. */
  | { readonly kind: 'not-yours' }
  /** None asked and none of theirs is current (or they may manage no season's teams). */
  | { readonly kind: 'none' };

/** The `?season=` of a page's query, the first one given, if any. */
export function askedSeason(
  query: Readonly<Record<string, string | string[] | undefined>>,
): string | undefined {
  const value = query['season'];
  const first = typeof value === 'string' ? value : value?.[0];
  return first === undefined || first === '' ? undefined : first;
}

/** The season Teams shows for `asked` among `seasons` (pure, for its test). */
export function chooseTeamsSeason(
  seasons: readonly ManagedSeason[],
  asked: string | undefined,
): TeamsSeasonChoice {
  if (asked !== undefined) {
    // Two programs' seasons made before T-929 may share a short name: all here are this
    // person's, so the first, the newest in the order the list keeps (fix 1).
    const season = seasons.find((s) => s.slug === asked);
    return season === undefined ? { kind: 'not-yours' } : { kind: 'season', season };
  }
  // None current (between seasons): the way to start one, as before 2.293 (fix 1); an
  // older season is still reached by the picker's `?season=`.
  const season = seasons.find((s) => s.isCurrent);
  return season === undefined ? { kind: 'none' } : { kind: 'season', season };
}

/** Whether a team's program is worth naming: this person manages seasons of more than one. */
export function namesPrograms(seasons: readonly ManagedSeason[]): boolean {
  return new Set(seasons.map((s) => s.programId)).size > 1;
}

/**
 * Admin → Teams of one season (`?season=`), the one place its address is made (fix 1). The
 * address helper keeps `season` for the public pages' own option and drops it on a private
 * page (T-34), so the admin's `?season=` is added here, as the admin's menu adds it.
 */
export function teamsOfSeasonUrl(league: LeagueAddressee, slug: string): string {
  const query = new URLSearchParams({ season: slug }).toString();
  return `${leagueUrl(league, 'admin-area', { area: 'teams' })}?${query}`;
}
