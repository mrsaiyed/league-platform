// The season's "Awards" link (step 2.282): only when the league's switch is on and the
// season has awards, so the home never offers an empty page.
import { leagueUrl } from '@srleagues/core';
import type { PublicAwardWeek } from '@srleagues/core';

type League = Parameters<typeof leagueUrl>[0];

/** The awards page's address for this season, or undefined when there is nothing to show. */
export function awardsLinkOf(
  league: League,
  season: { readonly slug: string; readonly isCurrent: boolean },
  weeks: readonly PublicAwardWeek[] | undefined,
): string | undefined {
  if (weeks === undefined || weeks.length === 0) return undefined;
  return leagueUrl(league, 'awards', { season: season.isCurrent ? undefined : season.slug });
}
