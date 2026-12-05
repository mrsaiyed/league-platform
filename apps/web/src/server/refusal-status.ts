// Step 2.217 (record 108, T-980): the gate's refusal worked out in the proxy, so that a
// refused page can be drawn by the server and still answer with its status. Next.js 16.4
// (and 16.5) answers a page that calls `notFound()` or `forbidden()` outside any Suspense
// boundary with an empty shell that only its script fills in; inside one, the boundary's
// fallback is drawn by the server but the answer is 200. So the proxy asks the same gate
// the page asks (resolveLeagueRequest and leaguePageOutcome), sets the status (404 or 403)
// on its answer, and the layouts, asking the same request worked out once
// (load-league-page.ts, leagueViewAndRefusal), put the refusal screen as the fallback of a
// Suspense boundary around the page, which still refuses. The page decides as before: when the proxy says nothing, the page answers as it
// did before this step. A page's own "not found" (a missing game) is not known here.
import { adminAreas, isSystemShortName, type AdminArea } from '@srleagues/core';
import type { RequestFacts } from './context.ts';
import {
  leaguePageOutcome,
  resolveLeagueRequest,
  type GateDeps,
  type LeagueWant,
  type ResolvedLeagueRequest,
} from './league-gate.ts';

export type Refusal = 404 | 403;

const isAdminArea = (word: string): word is AdminArea =>
  (adminAreas as readonly string[]).includes(word);

/**
 * The kind of page an address asks the gate for, as the page itself asks (loadLeaguePage):
 * the admin's home, an admin area, the tracker, or a public page; null for addresses the
 * proxy leaves to the page (ours, the invitation page, which is not gated, and logos).
 */
export function wantOfPath(path: string): LeagueWant | null {
  const parts = (path.split(/[?#]/)[0] ?? '').split('/').slice(1);
  const first = parts[0] ?? '';
  if (first === '' || isSystemShortName(first)) return null;
  const second = parts[1] ?? '';
  if (second === 'invitation' || second === 'logos') return null;
  if (second === 'score') return { page: 'score' };
  if (second !== 'admin') return { page: 'site' };
  const area = parts[2] ?? '';
  if (area === '') return { page: 'admin', area: null };
  // The bin is open to anyone with an area of the admin (bin-page.tsx asks for no area).
  if (area === 'settings' && parts[3] === 'bin') return { page: 'admin', area: null };
  // An admin address of no area is the page's own "not found" ([...missing]: 'site').
  return isAdminArea(area) ? { page: 'admin', area } : { page: 'site' };
}

/**
 * The status the gate gives this address, or null when it shows, forwards or sends to
 * sign-in (a visitor at the admin or the tracker): those are the page's own to answer.
 */
export async function refusalOf(facts: RequestFacts, deps: GateDeps): Promise<Refusal | null> {
  if (wantOfPath(facts.path) === null) return null;
  return refusalOfResolved(facts.path, await resolveLeagueRequest(facts, deps));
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
