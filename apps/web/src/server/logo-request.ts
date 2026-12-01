// Whom a league's pages are shown to for this request, for a logo's address (step 2.274):
// the gate's own answer for a league page (league-gate.ts), so a logo is shown exactly to
// those who may see the pages that show it. A forward, a refusal, a deleted league and
// any other answer than "show" is null: the logo's address then says "not found".
import { getConfig } from './config.ts';
import {
  addressMatchesRoute,
  leaguePageOutcome,
  resolveLeagueRequest,
  type GateDeps,
} from './league-gate.ts';
import type { LogoViewer } from './logos.ts';
import { thisRequestFacts } from './this-request.ts';

export async function logoViewerOf(
  routeLeague: string,
  ports: Omit<GateDeps, 'siteOrigin'>,
): Promise<LogoViewer> {
  const facts = await thisRequestFacts();
  if (!addressMatchesRoute(facts.path, routeLeague)) return null;
  const resolved = await resolveLeagueRequest(facts, {
    ...ports,
    siteOrigin: getConfig().PUBLIC_BASE_URL,
  });
  const outcome = leaguePageOutcome(resolved, { page: 'site' });
  if (outcome.kind !== 'show') return null;
  const { context } = outcome.view;
  return { leagueId: context.league.id, signedIn: context.account !== null };
}
