// Where a league page asks who is signed in on this device (step 2.176, T-989): the
// league's own endpoint address, built by the one helper (leagueApiUrl, T-34), with the
// page the person is on; and its answer as the page's script reads it. One read, with the
// device's own sign-in, never kept by any cache (the answer says private, no-store too); a
// read that fails is a visitor's answer, so the page keeps its sign-in link.
import { leagueApiUrl } from '@srleagues/core';
import { z } from 'zod';

/** The address parts of the endpoint, under the league's (server/account-menu-endpoint.ts). */
export const accountMenuParts = ['account-menu'] as const;

export function accountMenuAddress(league: { readonly id: string }, from: string): string {
  return `${leagueApiUrl(league, accountMenuParts)}?${new URLSearchParams({ from }).toString()}`;
}

const href = z.string().startsWith('/');

/** The account button of the person signed in (account-menu.ts), with its first line worded. */
export const shownAccountMenu = z.object({
  initial: z.string().min(1).max(4),
  /** "Signed in as …", worded by the server. */
  who: z.string(),
  accountId: z.string(),
  adminHref: href.nullable(),
  gamesHref: href.nullable(),
  myTeam: z.object({ href, several: z.boolean() }).nullable(),
  accountHref: href,
  onScoringPage: z.boolean(),
  signOutFields: z.record(z.string(), z.string()),
});
export type ShownAccountMenu = z.infer<typeof shownAccountMenu>;

export const accountMenuReply = z.object({ menu: shownAccountMenu.nullable() });
export type AccountMenuReply = z.infer<typeof accountMenuReply>;

/** One read from the page at `address`: the person's menu, or null for a visitor. */
export type ReadAccountMenu = (address: string) => Promise<ShownAccountMenu | null>;

export const browserReadAccountMenu: ReadAccountMenu = async (address) => {
  try {
    const response = await fetch(address, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return null;
    const parsed = accountMenuReply.safeParse(await response.json());
    return parsed.success ? parsed.data.menu : null;
  } catch {
    return null;
  }
};
