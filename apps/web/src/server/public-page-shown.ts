// Step 2.217 part 3 (record 108, T-992): a team's and a player's public page asked by the
// proxy before the page draws, so that a missing team or player answers 404 with its screen
// drawn by the server (refusal-status.ts), as a missing game does (public-game-shown.ts).
// Each is one small read, as a visitor, of only what the page refuses for everyone; should
// the page refuse more, these say "shown" and the page refuses as before (no status from
// the proxy). The app's own data requests (RSC) are not asked.
import { readPlayerShown } from '@srleagues/core';
import { playerAddress } from './player-address.ts';
import type { WebPorts } from './ports.ts';

/**
 * Whether the season has a team at this short name (team-page.tsx's loadTeamHead finds none
 * for any other): the season's teams only, not the records, statistics and roster.
 */
export async function publicTeamInSeason(
  { publicStats }: Pick<WebPorts, 'publicStats'>,
  leagueId: string,
  seasonId: string,
  teamSlug: string,
): Promise<boolean> {
  const teams = await publicStats.readStoreOf(leagueId).teams(seasonId);
  return teams.some((team) => team.slug === teamSlug);
}

/**
 * Whether a player's address can be a page (player-page.tsx): the address stands for a
 * person in this league (no read), the league shows player pages, and the person is there
 * and not taken off public pages (readPlayerShown; the person is read only when the league
 * shows player pages, in the snapshot the page's names are read in, T-81).
 */
export async function publicPlayerShown(
  { publicStats }: Pick<WebPorts, 'publicStats'>,
  leagueId: string,
  sealed: string,
): Promise<boolean> {
  const personId = playerAddress.personOf(leagueId, sealed);
  if (personId === undefined) return false;
  return readPlayerShown(
    { people: (ids) => publicStats.statisticsOf(leagueId, ({ store }) => store.people(ids)) },
    { personId, pages: await publicStats.playerPagesOf(leagueId) },
  );
}
