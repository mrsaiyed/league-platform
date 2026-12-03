// Edit site's addresses (step 2.308), through the one address helper (T-34).
import { leagueUrl, type LeagueAddressee } from '@srleagues/core';
import { pageKeys, type PageKey } from '@srleagues/contracts';

export function editSiteAddress(
  league: LeagueAddressee,
  query: Readonly<Record<string, string>> = {},
): string {
  return leagueUrl(league, 'admin-area', { area: 'site', query });
}

/** The page a form or an address names, Home when it names none it knows. */
export function pageKeyOf(value: string | undefined): PageKey {
  return pageKeys.find((key) => key === value) ?? 'home';
}
