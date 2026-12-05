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

/** Edit site's preview sizes (step 2.324, S-329): the mirror drawn 390, 768 or 1280 wide. */
export const previewSizes = ['phone', 'tablet', 'laptop'] as const;
export type PreviewSize = (typeof previewSizes)[number];

/** The preview size an address names, or undefined (the mirror at the window's width). */
export function previewSizeOf(value: string | undefined): PreviewSize | undefined {
  return previewSizes.find((key) => key === value);
}
