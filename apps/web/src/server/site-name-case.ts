// An address typed with capitals works on every page of a league, not only its home
// (step 2.172, audit 2.106 L8): `/North-Valley/Schedule` is forwarded to
// `/North-Valley/schedule`, and the league's own page then puts the league's name right as
// it always did (league-gate.ts). Only the site's own words in an address (`schedule`,
// `teams`, `admin` and an area of the admin, `my/leave`, `score/{game}/upload`) are written small: a team's, a program's or a game's name, a token
// and the query are left exactly as typed, since they are not ours to change.
import { isLeagueSiteName, leaguePages } from '@srleagues/core';

/** The site's own pages that sit directly under the root, not under a league. */
const platformNames: ReadonlySet<string> = new Set([
  '_next',
  'account',
  'api',
  'privacy',
  'signin',
  'signup',
  'terms',
]);

/** The words a page of a program has after the program's name (`teams`, `schedule`...). */
const programWords: ReadonlySet<string> = new Set(
  Object.values(leaguePages).flatMap((spec) => {
    const first = spec.path[0];
    return spec.level === 'program' && first !== undefined && !first.startsWith(':') ? [first] : [];
  }),
);

/** Whether a page whose first word is `first` has `word` as its fixed word at `place`. */
function laterWord(first: string, place: number, word: string): boolean {
  return Object.values(leaguePages).some(
    (spec) =>
      spec.path[0] === first.toLowerCase() && spec.path.length > place && spec.path[place] === word,
  );
}

/**
 * The same address with the site's own words written small, or null when it has none
 * written with capitals. `pathname` is the address's path as it arrived (still encoded).
 */
export function siteNamesWrittenSmall(pathname: string): string | null {
  const parts = pathname.split('/');
  // parts[0] is empty (the path starts with "/"), parts[1] the league.
  const league = parts[1];
  if (league === undefined || league === '' || platformNames.has(league.toLowerCase())) {
    return null;
  }
  const lower = (i: number, allowed: (word: string) => boolean): boolean => {
    const word = parts[i];
    if (word === undefined || word === word.toLowerCase() || !allowed(word.toLowerCase())) {
      return false;
    }
    parts[i] = word.toLowerCase();
    return true;
  };
  const second = parts[2];
  if (second === undefined) return null;
  // `/{league}/{page}`; else `/{league}/{program}/{page}` for a page of a program.
  // An area of the admin is one of the site's words too (`/{league}/admin/{area}`).
  // Every fixed word of a page further in is the site's too (`/{league}/my/leave`,
  // `/{league}/score/{game}/upload`, fix 1), each lowered only where a page has it.
  const changed = isLeagueSiteName(second)
    ? [
        lower(2, () => true),
        second.toLowerCase() === 'admin' && lower(3, () => true),
        ...parts.slice(3).map((_, j) => lower(3 + j, (word) => laterWord(second, j + 1, word))),
      ].some(Boolean)
    : lower(3, (word) => programWords.has(word));
  return changed ? parts.join('/') : null;
}

/**
 * Where a request for an address typed with capitals is forwarded (a 308), or null when it
 * is not: only a GET or HEAD, only a league's page with a site word in capitals. Built on
 * the site's own address (PUBLIC_BASE_URL), as the site's other full redirects are, never on
 * the Host the request came with (fix 1); the query is carried exactly as typed.
 */
export function forwardedAddress(
  method: string,
  url: URL,
  siteOrigin: string | undefined,
): string | null {
  if (siteOrigin === undefined || (method !== 'GET' && method !== 'HEAD')) return null;
  const written = siteNamesWrittenSmall(url.pathname);
  return written === null ? null : new URL(`${written}${url.search}`, siteOrigin).toString();
}
