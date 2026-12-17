// The address of "Where schools are" (step 2.354, S-416), built by the one address helper.
import { leagueUrl } from '@srleagues/core';

type Addressee = Parameters<typeof leagueUrl>[0];

/** Admin → Teams → Where schools are, for one season (its `?season=`). */
export function schoolPlacesUrl(league: Addressee, seasonSlug: string): string {
  const query = new URLSearchParams({ season: seasonSlug }).toString();
  return `${leagueUrl(league, 'admin-area', { area: 'teams', subpath: ['places'] })}?${query}`;
}
