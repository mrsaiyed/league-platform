// Step 2.217 part 2 (record 108, T-988): whether a league's game page shows the game, asked
// by the proxy before the page draws, so that a missing game answers 404 with its screen
// drawn by the server (refusal-status.ts). The same two reads, as a visitor, that the game's
// page makes (features/live-game/game-page-read.ts): the page shows the game only when both
// answer, and so does this. The page's own read is not shared with it (the proxy runs
// before the page, in another request scope), so a game page loaded whole costs this one
// read more; the app's own data requests (RSC, "Show newer plays" with scripts on) do not.
import { publicViewer, readGamePage, readGameSnapshot } from '@srleagues/core';
import { publicPlayerKey } from './player-key.ts';
import type { WebPorts } from './ports.ts';

export async function publicGameShown(
  { tracker }: Pick<WebPorts, 'tracker'>,
  leagueId: string,
  game: string,
): Promise<boolean> {
  return tracker.gameReadsOf(leagueId, async ({ store, audience, policy }) => {
    const viewing = { leagueId, viewer: publicViewer(leagueId), audience, policy };
    const shown = await readGameSnapshot(
      store,
      { gameId: game },
      viewing,
      tracker.clock.now(),
      publicPlayerKey,
    );
    if (!shown.ok) return false;
    return (await readGamePage(store, { gameId: game }, viewing, publicPlayerKey)).ok;
  });
}
