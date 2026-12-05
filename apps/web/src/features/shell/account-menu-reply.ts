// The answer of a league's account-menu read (account-menu-address.ts, step 2.176, T-989)
// as the page's script reads it. One read, with the device's own sign-in, never kept by any
// cache (the answer says private, no-store too); a read that fails, or an answer of any other
// shape, is a visitor's answer, so the page keeps its sign-in link.
//
// Sent to the browser with every league page, so it imports nothing: neither
// @srleagues/core nor a schema library, whose code would then weigh on every public page
// (the public-page size budget, T-161). The shape is checked by hand below.

/** The account button of the person signed in (account-menu.ts), with its first line worded. */
export type ShownAccountMenu = {
  readonly initial: string;
  /** "Signed in as …", worded by the server. */
  readonly who: string;
  readonly accountId: string;
  readonly adminHref: string | null;
  readonly gamesHref: string | null;
  readonly myTeam: { readonly href: string; readonly several: boolean } | null;
  readonly accountHref: string;
  readonly onScoringPage: boolean;
  readonly signOutFields: Readonly<Record<string, string>>;
};

export type AccountMenuReply = { readonly menu: ShownAccountMenu | null };

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** A path of this site: never another site's address, `//elsewhere` included. */
const isHref = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
const isHrefOrNull = (value: unknown): value is string | null => value === null || isHref(value);

function shownMenuOf(value: unknown): ShownAccountMenu | undefined {
  if (!isFields(value)) return undefined;
  const { initial, who, accountId, adminHref, gamesHref, myTeam, accountHref } = value;
  const { onScoringPage, signOutFields } = value;
  if (typeof initial !== 'string' || initial.length < 1 || initial.length > 4) return undefined;
  if (typeof who !== 'string' || typeof accountId !== 'string') return undefined;
  if (!isHrefOrNull(adminHref) || !isHrefOrNull(gamesHref) || !isHref(accountHref)) {
    return undefined;
  }
  if (typeof onScoringPage !== 'boolean' || !isFields(signOutFields)) return undefined;
  const fields = Object.entries(signOutFields);
  if (!fields.every(([, field]) => typeof field === 'string')) return undefined;
  let team: ShownAccountMenu['myTeam'] = null;
  if (myTeam !== null) {
    if (!isFields(myTeam) || !isHref(myTeam.href) || typeof myTeam.several !== 'boolean') {
      return undefined;
    }
    team = { href: myTeam.href, several: myTeam.several };
  }
  return {
    initial,
    who,
    accountId,
    adminHref,
    gamesHref,
    myTeam: team,
    accountHref,
    onScoringPage,
    signOutFields: Object.fromEntries(fields as [string, string][]),
  };
}

/** The menu an answer of the read holds: null for a visitor and for any other shape. */
export function menuOfReply(reply: unknown): ShownAccountMenu | null {
  if (!isFields(reply)) return null;
  return reply.menu === null ? null : (shownMenuOf(reply.menu) ?? null);
}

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
    return menuOfReply(await response.json());
  } catch {
    return null;
  }
};
