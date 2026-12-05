// Where a league page asks who is signed in on this device (step 2.176, T-989): the
// league's own endpoint address, built by the one helper (leagueApiUrl, T-34), with the
// page the person is on. Server only: the page's script reads the answer through
// account-menu-reply.ts, which imports nothing from @srleagues/core, so the core's code is
// not sent to every browser (the public-page size budget, T-161).
import { leagueApiUrl } from '@srleagues/core';

/** The address parts of the endpoint, under the league's (server/account-menu-endpoint.ts). */
export const accountMenuParts = ['account-menu'] as const;

export function accountMenuAddress(league: { readonly id: string }, from: string): string {
  return `${leagueApiUrl(league, accountMenuParts)}?${new URLSearchParams({ from }).toString()}`;
}
