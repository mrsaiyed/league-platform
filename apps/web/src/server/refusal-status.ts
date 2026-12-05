// Step 2.217 (record 108, T-980): the gate's refusal worked out in the proxy, so that a
// refused page can be drawn by the server and still answer with its status. Next.js 16.4
// (and 16.5) answers a page that calls `notFound()` or `forbidden()` outside any Suspense
// boundary with an empty shell that only its script fills in; inside one, the boundary's
// fallback is drawn by the server but the answer is 200. So the proxy asks the same gate
// the page asks (resolveLeagueRequest and leaguePageOutcome), sets the status (404 or 403)
// on its answer, and the layouts, asking the same request worked out once
// (load-league-page.ts, leagueViewAndRefusal), draw the refusal screen in place of the page
// when the proxy set that status on this answer (fix round 1). The page decides as before
// when the proxy says nothing, and for the app's own data requests (RSC). Of a page's own
// "not found", the proxy knows a missing game only (part 2, T-988, by one read more).
import {
  adminAreas,
  isShortNameFormat,
  isSystemShortName,
  platformPages,
  type AdminArea,
} from '@srleagues/core';
import type { RequestFacts } from './context.ts';
import {
  leaguePageOutcome,
  resolveLeagueRequest,
  type GateDeps,
  type LeagueWant,
  type ResolvedLeagueRequest,
} from './league-gate.ts';
import { isGameIdFormat } from './league-api.ts';
import { platformPageReleases, shownHere } from './releases.ts';

export type Refusal = 404 | 403;

const isAdminArea = (word: string): word is AdminArea =>
  (adminAreas as readonly string[]).includes(word);

/**
 * The admin's routes under `app/[league]/admin`, by area: for each, the addresses below the
 * area that have a page of their own (`[id]` for one dynamic part). Any other address under
 * the admin is `admin/[...missing]`, which asks the gate for a public page and then answers
 * "not found" (an area not released, `registration` and `messages`, included). Written by
 * hand from the route folders: a page added under the admin is added here
 * (`refusal-status.test.ts` and the shell check guard it).
 */
const adminRoutes: Readonly<Partial<Record<AdminArea, readonly (readonly string[])[]>>> = {
  games: [[], ['scorekeepers'], ['[id]'], ['[id]', 'edit']],
  people: [[], ['[id]']],
  schedule: [[], ['import'], ['venues']],
  season: [[], ['divisions']],
  settings: [[], ['activity'], ['admins'], ['delete'], ['export'], ['hand-over'], ['setup']],
  site: [[]],
  standings: [[]],
  teams: [[], ['[id]']],
};

const routeMatches = (route: readonly string[], rest: readonly string[]): boolean =>
  route.length === rest.length && route.every((part, i) => part === '[id]' || part === rest[i]);

/** The tracker's own files under `score/`, route handlers that are not gated. */
const trackerFiles: readonly string[] = ['manifest.webmanifest', 'tracker-worker.js'];

/**
 * The kind of page an address asks the gate for, exactly as the page drawn at it asks
 * (loadLeaguePage): the admin's home, an admin area, the tracker, or a public page; null for
 * addresses the proxy leaves to the page (ours, the invitation page, which is not gated,
 * logos, the tracker's files, and anything that is no league's address: a public file). A wrong answer here gives a page that answers 404 a 403
 * (the review of step 2.217); null is always safe: the page then answers as before.
 */
/**
 * Our own pages not built yet that are one word (`/status`, `/contact`…): none has a route of
 * its own; the route of an unknown league address answers them (unreleased-page.ts).
 */
const unbuiltOwnWords: ReadonlySet<string> = new Set(
  Object.entries(platformPages).flatMap(([page, words]) =>
    platformPageReleases[page as keyof typeof platformPages] === 'not-built' && words.length === 1
      ? words
      : [],
  ),
);

/**
 * The first words of our own pages not built yet, of any length: where those pages are drawn
 * (local work, tests), an address under one is left to its placeholder (part 2).
 */
const unbuiltFirstWords: ReadonlySet<string> = new Set(
  Object.entries(platformPages).flatMap(([page, words]) =>
    platformPageReleases[page as keyof typeof platformPages] === 'not-built' &&
    words[0] !== undefined
      ? [words[0]]
      : [],
  ),
);

/**
 * Our own words with a route of their own (the folders under `app/(platform)` and `app/api`):
 * those, and every address under them, are left to their routes. Any other word of ours
 * (`/admin`, `/news`) has none and is answered by an unknown league's route, so it is asked
 * for as an unknown league's address is (part 2, T-988): both answer alike. Written by hand;
 * `refusal-status.test.ts` walks the folders.
 */
export const routedOwnWords: ReadonlySet<string> = new Set([
  'account',
  'api',
  'privacy',
  'signin',
  'signup',
  'terms',
]);

/**
 * `unreleasedShown` says whether pages not built yet are drawn here (releases.ts): where they
 * are not (staging, production), one of our own one-word pages not built yet is asked for as
 * an unknown league's address is, so both answer alike, byte for byte (fix round 2,
 * nothing-unfinished-test); where they are, its placeholder is left to its page.
 */
export function wantOfPath(
  path: string,
  unreleasedShown: () => boolean = () => shownHere().unreleased,
): LeagueWant | null {
  const parts = (path.split(/[?#]/)[0] ?? '').split('/').slice(1);
  const first = parts[0] ?? '';
  if (unbuiltOwnWords.has(first)) {
    if (unreleasedShown()) return null;
    return { page: 'site' };
  }
  if (isSystemShortName(first) && !routedOwnWords.has(first)) {
    if (unbuiltFirstWords.has(first) && unreleasedShown()) return null;
    return { page: 'site' };
  }
  // Only an address whose first word could be a league's short name: the app's public
  // files (`/fixtures-template.csv`, the tracker's icons) and route handlers such as
  // `/robots.txt` are left alone, so a download is never given a status (fix round 1).
  if (!isShortNameFormat(first) || isSystemShortName(first)) return null;
  const second = parts[1] ?? '';
  if (second === 'invitation' || second === 'logos') return null;
  const rest = parts.slice(2);
  if (second === 'score') {
    if (rest.length === 1 && trackerFiles.includes(rest[0] ?? '')) return null;
    // `score/[game]` and `score/[game]/upload`; anything else is `(site)/[...missing]`.
    const tracker = rest.length === 1 || (rest.length === 2 && rest[1] === 'upload');
    return tracker && rest[0] !== '' ? { page: 'score' } : { page: 'site' };
  }
  if (second !== 'admin') return { page: 'site' };
  const area = rest[0] ?? '';
  if (area === '') return rest.length <= 1 ? { page: 'admin', area: null } : { page: 'site' };
  const below = rest.slice(1);
  // The bin is open to anyone with an area of the admin (bin-page.tsx asks for no area).
  if (area === 'settings' && below.length === 1 && below[0] === 'bin') {
    return { page: 'admin', area: null };
  }
  const routes = isAdminArea(area) ? adminRoutes[area] : undefined;
  if (isAdminArea(area) && routes?.some((route) => routeMatches(route, below)) === true) {
    return { page: 'admin', area };
  }
  return { page: 'site' };
}

/**
 * The game a league's game page (`/{league}/games/{game}`) is asked for, decoded as the route
 * hands it to the page, or null for any other address (step 2.217 part 2, T-988).
 */
export function gameOfPath(path: string): string | null {
  const parts = (path.split(/[?#]/)[0] ?? '').split('/').slice(1);
  if (parts.length !== 3 || parts[1] !== 'games' || parts[2] === '') return null;
  if (wantOfPath(path)?.page !== 'site') return null;
  try {
    return decodeURIComponent(parts[2] ?? '');
  } catch {
    return null;
  }
}

/** A page's own reads the proxy asks for, before the page draws (T-988). */
export type PageOwnReads = {
  /** Whether the league's game page shows this game (public-game-shown.ts). */
  readonly gameShown: (leagueId: string, game: string) => Promise<boolean>;
};

/**
 * A page's own "not found" where the gate shows the league: today a game's page, whose game
 * is not there, not public, another league's, or not an id. Null when not asked or shown.
 */
async function ownNotFound(
  path: string,
  resolved: ResolvedLeagueRequest,
  own: PageOwnReads | null,
): Promise<Refusal | null> {
  const game = gameOfPath(path);
  if (game === null || own === null) return null;
  const outcome = leaguePageOutcome(resolved, { page: 'site' });
  if (outcome.kind !== 'show') return null;
  if (!isGameIdFormat(game)) return 404;
  return (await own.gameShown(outcome.view.context.league.id, game)) ? null : 404;
}

/**
 * The status the gate gives this address, or null when it shows, forwards or sends to
 * sign-in (a visitor at the admin or the tracker): those are the page's own to answer.
 * `identify` identifies the session cookie, null with none. For a public page it is called
 * only when the page is refused to a visitor: a league open to a visitor is open to anyone
 * signed in (mayOpenLeague: live and archived leagues to all), so a public page of a shown
 * league costs no identification here (the review of step 2.217). A hidden league and no
 * league are refused to a visitor alike, and then take the same second way. Where the gate
 * shows a game's page, `own` asks whether the game is there (part 2, T-988): one read more,
 * no identification, as the page reads the game as a visitor.
 */
export async function refusalOf(
  facts: Omit<RequestFacts, 'session'>,
  identify: (() => Promise<RequestFacts['session']>) | null,
  deps: GateDeps,
  own: PageOwnReads | null = null,
): Promise<Refusal | null> {
  const want = wantOfPath(facts.path);
  if (want === null) return null;
  if (identify === null || want.page === 'site') {
    const asVisitor = await resolveLeagueRequest({ ...facts, session: null }, deps);
    if (identify === null || leaguePageOutcome(asVisitor, want).kind === 'show') {
      return (
        refusalOfResolved(facts.path, asVisitor) ?? (await ownNotFound(facts.path, asVisitor, own))
      );
    }
  }
  const session = await identify();
  const resolved = await resolveLeagueRequest({ ...facts, session }, deps);
  return refusalOfResolved(facts.path, resolved) ?? (await ownNotFound(facts.path, resolved, own));
}

/** The same, from a request already worked out (the proxy's, or the page's own). */
export function refusalOfResolved(path: string, resolved: ResolvedLeagueRequest): Refusal | null {
  const want = wantOfPath(path);
  if (want === null) return null;
  const outcome = leaguePageOutcome(resolved, want);
  switch (outcome.kind) {
    case 'not-found':
    case 'league-deleted':
      return 404;
    case 'no-access':
      return outcome.signedIn ? 403 : null;
    default:
      return null;
  }
}
