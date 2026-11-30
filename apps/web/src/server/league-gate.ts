// What a request for one of a league's pages gets (U-6, U-9), decided before any
// page is drawn. Plain functions of the request's facts and the ports, so they are
// tested without a server; load-league-page.ts turns the answer into Next.js's
// "not found", "forward" and "forbidden".
//
// - A league that does not exist, is in the bin, or is hidden from this person (a
//   draft league, to anyone without an admin area in it; a suspended league, to
//   anyone but its owner and admins: mayOpenLeague) is "not found", the same answer
//   for all three, so a hidden league is never given away (U-9, step 2.87). A former
//   short name forwards only for those who may see the league.
// - An admin address or the tracker, in a league this person may see, without the
//   access it needs, is "no access", whoever they are (U-6). The address shows
//   where you ask to go; it never proves you may.
// - A session that is live but none of our accounts' (an AccountRefusal, record 055)
//   is sent to the account page, which says what is wrong and offers to sign out.
//
// A request is worked out once (resolveLeagueRequest: one request id, one read of
// the person's access, made for a missing league as for a hidden one, T-449), and each layout and page of it then gets its own answer
// (leaguePageOutcome). The page must also be the one Next.js chose for the address
// the proxy wrote down (addressMatchesRoute): if not, the proxy did not run for this
// request, and the answer is "not found" rather than trust a header (record 020).
import {
  mayOpenLeague,
  mayOpenTracker,
  openAdminAreas,
  type AccessHolder,
  type AdminArea,
} from '@srleagues/core';
import {
  commandContextOf,
  requestContext,
  signInShutFor,
  type ContextDeps,
  type LeagueRequestContext,
  type RequestFacts,
} from './context.ts';
import type { WebPorts } from './ports.ts';

/** The kind of league page asked for. `area` null is the admin's home. */
export type LeagueWant =
  | { readonly page: 'site' }
  | { readonly page: 'admin'; readonly area: AdminArea | null }
  | { readonly page: 'score' };

/** What a page that may be shown knows about who is looking. */
export type LeagueView = {
  readonly context: LeagueRequestContext;
  /** The admin areas open to this person, in order; empty for visitors. */
  readonly areas: readonly AdminArea[];
  /** Whether this person runs the league (has any area of the admin). */
  readonly runsTheLeague: boolean;
  /** Whether this person may score games here (the tracker, P2 §4), for the account menu. */
  readonly mayScore: boolean;
};

export type LeagueOutcome =
  | { readonly kind: 'show'; readonly view: LeagueView }
  | { readonly kind: 'not-found' }
  /**
   * Step 2.133 (O-10, T-619): the league was deleted by its owner; told only to its own
   * people, signed in. Drawn as "not found" with plain words that the league was deleted.
   */
  | { readonly kind: 'league-deleted' }
  /** Forward permanently to the one proper address. */
  | { readonly kind: 'forward'; readonly to: string }
  /** U-6: "you do not have access". */
  | { readonly kind: 'no-access'; readonly signedIn: boolean }
  /** The session is none of our accounts' (record 055): the account page explains. */
  | { readonly kind: 'account-problem' };

export type GateDeps = ContextDeps & Pick<WebPorts, 'accessOf'>;

/**
 * A request about one league, worked out once: either its answer already (the
 * league is not there for this person, or the address forwards), or the league and
 * what this person holds in it.
 */
export type ResolvedLeagueRequest =
  | { readonly kind: 'settled'; readonly outcome: LeagueOutcome }
  | {
      readonly kind: 'league';
      readonly context: LeagueRequestContext;
      readonly holder: AccessHolder | undefined;
      /**
       * Step 2.212: served as a visitor's because signing in is shut; a page that needs a
       * signed-in person is then sent to the account page, which says so.
       */
      readonly signInShut?: true;
    };

const settled = (outcome: LeagueOutcome): ResolvedLeagueRequest => ({ kind: 'settled', outcome });

/** A league id no league ever has: what a "not there" read asks about. */
export const noLeagueId = '00000000-0000-0000-0000-000000000000';

/**
 * The access read a signed-in person's request makes when its league is not there
 * (T-449): the same read, in the same place, as for a league that is there but hidden
 * from them, so a hidden league costs the gate no more reads than a missing one. Its
 * answer is never used. A visitor's request reads no access either way.
 */
export async function readAccessOfNoLeague(
  facts: RequestFacts,
  deps: Pick<WebPorts, 'accessOf'> & Pick<ContextDeps, 'newRequestId'>,
): Promise<void> {
  if (facts.session === null || !facts.session.ok) return;
  await deps.accessOf({
    leagueId: noLeagueId,
    accountId: facts.session.value.accountId.toLowerCase(),
    requestId: deps.newRequestId(),
  });
}

export async function resolveLeagueRequest(
  facts: RequestFacts,
  deps: GateDeps,
): Promise<ResolvedLeagueRequest> {
  // One id for everything done for this request, a forward's access read included.
  const requestId = deps.newRequestId();
  return resolveWith(facts, { ...deps, newRequestId: () => requestId });
}

async function resolveWith(facts: RequestFacts, deps: GateDeps): Promise<ResolvedLeagueRequest> {
  const built = await requestContext(facts, deps);
  if (!built.ok) {
    const refusal = built.error;
    switch (refusal.code) {
      case 'unknown-host':
        return settled({ kind: 'not-found' });
      // Read as for a league that is there and hidden (T-449): the same answer at the
      // same cost.
      case 'league-not-found':
        await readAccessOfNoLeague(facts, deps);
        return settled({ kind: 'not-found' });
      // Step 2.133 (T-619): only the league's own people, signed in, are told it was
      // deleted; anyone else is told it is not found, after one read as for a missing
      // league (T-449).
      case 'league-deleted': {
        if (facts.session === null || !facts.session.ok) return settled({ kind: 'not-found' });
        const held = await deps.heldDeletedLeague(
          refusal.leagueId,
          facts.session.value.accountId.toLowerCase(),
        );
        return settled({ kind: held ? 'league-deleted' : 'not-found' });
      }
      case 'forward':
        return settled({ kind: 'forward', to: refusal.to });
      case 'account-problem':
        return settled({ kind: 'account-problem' });
      // The proxy renews a session whose cookie ran out before any page sees it
      // (renew-session.ts). A token that still fails here (it ran out in between, or
      // the session ended) is drawn as for a visitor; the next request renews or
      // clears it.
      case 'renew-session':
      case 'session-ended':
        return resolveWith({ ...facts, session: null }, deps);
      case 'league-moved': {
        const accountId =
          facts.session !== null && facts.session.ok
            ? facts.session.value.accountId.toLowerCase()
            : null;
        const holder = await deps.accessOf({
          leagueId: refusal.leagueId,
          accountId,
          requestId: deps.newRequestId(),
        });
        return settled(
          mayOpenLeague(refusal.status, holder)
            ? { kind: 'forward', to: refusal.to }
            : { kind: 'not-found' },
        );
      }
    }
  }

  const context = built.value;
  // One of our own words (`/api`, `/admin`) reached a league's page: there is none.
  if (context.kind !== 'league') return settled({ kind: 'not-found' });
  const holder =
    context.account === null ? undefined : await deps.accessOf(commandContextOf(context));
  if (!mayOpenLeague(context.league.status, holder)) return settled({ kind: 'not-found' });
  return signInShutFor(facts)
    ? { kind: 'league', context, holder, signInShut: true }
    : { kind: 'league', context, holder };
}

/** The answer for one kind of page, from a request worked out once. */
export function leaguePageOutcome(
  resolved: ResolvedLeagueRequest,
  want: LeagueWant,
): LeagueOutcome {
  if (resolved.kind === 'settled') return resolved.outcome;
  const { context, holder } = resolved;
  const areas = openAdminAreas(holder);
  const allowed =
    want.page === 'site' ||
    (want.page === 'score' && mayOpenTracker(holder)) ||
    (want.page === 'admin' && (want.area === null ? areas.length > 0 : areas.includes(want.area)));
  if (!allowed) {
    // Step 2.212: nobody can sign in just now; the account page says so plainly.
    if (resolved.signInShut === true) return { kind: 'account-problem' };
    return { kind: 'no-access', signedIn: context.account !== null };
  }
  return {
    kind: 'show',
    view: { context, areas, runsTheLeague: areas.length > 0, mayScore: mayOpenTracker(holder) },
  };
}

/** Both steps at once, for one page. */
export async function leagueOutcome(
  facts: RequestFacts,
  want: LeagueWant,
  deps: GateDeps,
): Promise<LeagueOutcome> {
  return leaguePageOutcome(await resolveLeagueRequest(facts, deps), want);
}

/**
 * Whether the league part of the address the proxy wrote down (`path`) names the
 * same page as Next.js's `[league]` value (`routeLeague`), ignoring capitals: those
 * forward. They differ only when the proxy did not run and the header came from
 * the browser, or is missing; the page then answers "not found".
 */
export function addressMatchesRoute(path: string, routeLeague: string): boolean {
  if (!path.startsWith('/')) return false;
  const raw = path.slice(1).split(/[/?#]/)[0] ?? '';
  const first = decodeOnce(raw);
  if (first === undefined || first === '') return false;
  const route = routeLeague.toLowerCase();
  const routeDecoded = decodeOnce(routeLeague)?.toLowerCase();
  const asked = first.toLowerCase();
  return asked === route || asked === routeDecoded;
}

function decodeOnce(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}
