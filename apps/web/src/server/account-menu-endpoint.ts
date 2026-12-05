// GET /api/v1/leagues/{leagueId}/account-menu?from=… (step 2.176; T5 §4, T-95, T-989;
// record 066): what the account button at the top of a league page holds for the person
// signed in on this device, read by the page's own script once the page has arrived
// (features/shell/account-slot.tsx). So the page itself is drawn the same for everyone:
// a visitor's sign-in link, with nobody's address, initial or menu inside it, and only this
// answer, private to the device and never kept by any cache (`private, no-store`), says who
// is signed in. The refusal screen's "You are signed in as …" line reads the same answer.
//
// The league comes from the address and the account from the server's session
// (league-api.ts), never from the request; `from` is only the page the person is on, for
// "Sign out" to leave them there (the server checks it again when they sign out). A league
// the visitor may not see is "not found", word for word the other public reads' answer.
// A visitor, a session that no longer works and a read of the person's teams that fails
// each get the visitor's answer or a menu without "My team"; never an error that tells more.
import {
  leagueUrl,
  mayOpenLeague,
  type AccessHolder,
  type CommandContext,
  type LeagueAddressee,
} from '@srleagues/core';
import { accountMenuOf, type AccountMenu } from '../features/shell/account-menu.ts';
import type { AccountMenuReply } from '../features/shell/account-menu-address.ts';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import { refusalAnswer, type ApiAnswer, type ApiRefusal } from './league-api.ts';
import { leaguePageOutcome } from './league-gate.ts';
import { t } from './messages.ts';

const privately = { 'Cache-Control': 'private, no-store' } as const;

/** "Not found", word for word the other public reads' answer for a hidden league. */
const notFound: ApiAnswer = {
  status: 404,
  body: { error: 'not-found' },
  headers: { 'Cache-Control': 'no-store' },
};

/** The visitor's answer: the page keeps its sign-in link. */
export const noMenu: ApiAnswer = {
  status: 200,
  body: { menu: null } satisfies AccountMenuReply,
  headers: privately,
};

/** What the read needs from the web app's ports, bound to the request's league by the route. */
export type AccountMenuPorts = {
  /** What the account holds in the league, read fresh (T-75). */
  readonly accessOf: (context: CommandContext) => Promise<AccessHolder | undefined>;
  /** How many teams of the season in the league are the account's own (myTeamsOf). */
  readonly teamsOf: (
    leagueId: string,
    accountId: string,
    holder: AccessHolder | undefined,
  ) => Promise<number>;
};

/**
 * The page the person is on, as the page's script says it: a path of this league's own
 * (its home or under it), else the league's home. Never another site's address.
 */
export function pageOfAsk(league: LeagueAddressee, from: string | null): string {
  const home = leagueUrl(league, 'home');
  if (from === null || from.length > 2048 || !from.startsWith('/') || from.startsWith('//')) {
    return home;
  }
  const at = (from.split(/[?#]/)[0] ?? '').toLowerCase();
  const base = home.toLowerCase();
  return at === base || at.startsWith(`${base}/`) ? from : home;
}

/**
 * The answer to the read, from the league request as league-api.ts resolved it with the
 * ports beside it (or why there is none), and the page the person is on.
 */
export async function accountMenuRequest(
  resolved:
    | {
        readonly ok: true;
        readonly context: LeagueRequestContext;
        readonly email: string | null;
        readonly ports: AccountMenuPorts;
      }
    | { readonly ok: false; readonly refusal: ApiRefusal },
  from: string | null,
): Promise<ApiAnswer> {
  if (!resolved.ok) {
    if (resolved.refusal.status === 404) return notFound;
    return { ...refusalAnswer(resolved.refusal), headers: privately };
  }
  const { context, email, ports } = resolved;
  const holder =
    context.account === null ? undefined : await ports.accessOf(commandContextOf(context));
  // The league gate, as for the league's pages (U-9).
  if (!mayOpenLeague(context.league.status, holder)) return notFound;
  const account = context.account;
  if (account === null || email === null) return noMenu;
  const outcome = leaguePageOutcome({ kind: 'league', context, holder }, { page: 'site' });
  if (outcome.kind !== 'show') return noMenu;
  const teams = await ports.teamsOf(context.league.id, account.accountId, holder).catch(() => 0);
  const menu: AccountMenu | null = accountMenuOf(
    outcome.view,
    email,
    pageOfAsk(context.league, from),
    teams,
  );
  if (menu === null) return noMenu;
  // The address itself is said only inside the worded line.
  const { email: _said, ...rest } = menu;
  const body = {
    menu: { ...rest, who: t('account.signedInAs', { email: _said }) },
  } satisfies AccountMenuReply;
  return { status: 200, body, headers: privately };
}
