// GET /api/v1/leagues/{leagueId}/account-menu?from=…: what the account button of a league
// page holds for the person signed in on this device, read after the page (step 2.176).
// The handler is server/account-menu-endpoint.ts, which also runs the league gate (U-9).
import type { AccessHolder } from '@srleagues/core';
import { accountMenuParts } from '../../../../../../features/shell/account-menu-address.ts';
import { myTeamsOf } from '../../../../../../features/team-pages/index.ts';
import { accountMenuRequest } from '../../../../../../server/account-menu-endpoint.ts';
import { leagueEndpoint, respond } from '../../../../../../server/league-api-route.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  // A session that no longer works is a visitor here, as on the page that asks.
  const endpoint = await leagueEndpoint(accountMenuParts, 'visitor');
  const from = new URL(request.url).searchParams.get('from');
  if (!endpoint.ok) return respond(await accountMenuRequest(endpoint, from));
  const { context, holder, email, ports } = endpoint;
  const read = {
    // What the gate read already (league-api.ts), not read a second time.
    accessOf: async () => holder,
    teamsOf: async (leagueId: string, accountId: string, held: AccessHolder | undefined) =>
      (await myTeamsOf(ports, { leagueId, accountId, holder: async () => held })).teams.length,
  };
  return respond(await accountMenuRequest({ ok: true, context, email, ports: read }, from));
}
