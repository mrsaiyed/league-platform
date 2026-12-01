// Where in the admin an address is (step 2.103): whether it is the admin's at all (the
// league's layout then leaves its public header, menu and footer off, and the admin's own
// frame is drawn), and which area's page it is, so the menu can mark it.
import { leagueUrl, type AdminArea, type LeagueAddressee } from '@srleagues/core';

// An address is compared as it is written: the app's routes tell capitals from small
// letters, so `/…/Admin/teams` is no page of the admin, and must not be taken for one
// (taken for one, it lost the league's frame and got no admin frame: a bare page).
const plain = (address: string): string => (address.split(/[?#]/)[0] ?? '').replace(/\/+$/, '');

/** The admin's home, or one of its areas. */
export type StaffPlace = 'home' | AdminArea;

/** True for the admin's home and everything under it, with or without a query. */
export function isStaffAddress(league: LeagueAddressee, path: string): boolean {
  const base = plain(leagueUrl(league, 'admin'));
  const at = plain(path);
  return at === base || at.startsWith(`${base}/`);
}

/**
 * The part of the admin `path` (the address as it arrived) is in, among the `areas` this
 * person can use: the home, or the area the page is, or is under (a team under Teams).
 * Null for anything else, an address of no area included.
 */
export function staffPlaceAt(
  league: LeagueAddressee,
  path: string,
  areas: readonly AdminArea[],
): StaffPlace | null {
  const at = plain(path);
  if (at === plain(leagueUrl(league, 'admin'))) return 'home';
  for (const area of areas) {
    const base = plain(leagueUrl(league, 'admin-area', { area }));
    if (at === base || at.startsWith(`${base}/`)) return area;
  }
  return null;
}

const idShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One team's or one game's own page in the admin, and the list it belongs to. */
export type StaffThing = {
  readonly kind: 'team' | 'game';
  readonly id: string;
  /** The address of its list: Teams or Games. */
  readonly list: string;
};

/**
 * The team or game whose own page `path` is (a game's edit page too), so the admin's frame
 * can show that thing's season (step 2.129 fix 1, T-871). Null for every other address.
 */
export function staffThingAt(league: LeagueAddressee, path: string): StaffThing | null {
  const at = plain(path);
  const kinds = [
    ['team', 'teams', /^\/([^/]+)$/],
    ['game', 'games', /^\/([^/]+)(?:\/edit)?$/],
  ] as const;
  for (const [kind, area, rest] of kinds) {
    const list = plain(leagueUrl(league, 'admin-area', { area }));
    if (!at.startsWith(`${list}/`)) continue;
    const id = rest.exec(at.slice(list.length))?.[1];
    if (id !== undefined && idShape.test(id)) return { kind, id: id.toLowerCase(), list };
  }
  return null;
}
