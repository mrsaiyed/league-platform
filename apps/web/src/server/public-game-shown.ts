// Step 2.217 part 2 (record 108, T-988): whether a league's game page shows the game, asked
// by the proxy before the page draws, so that a missing game answers 404 with its screen
// drawn by the server (refusal-status.ts). Read as a visitor, in the league's own reads, as
// the game's page reads it (features/live-game/game-page-read.ts), by `readGameShown`: the
// only things the page's two reads refuse a game for, by two small reads, not the page's
// whole read again. The proxy runs before the page, in another request scope, so this is
// asked on every whole game page load: a live game's "Show newer plays" reloads the whole
// page (newer-plays-link.tsx), scripts on or off, so it is asked at every one of those too
// (the review of part 2). The app's own data requests (RSC) are not asked.
import { readGameShown } from '@srleagues/core';
import type { WebPorts } from './ports.ts';

export async function publicGameShown(
  { tracker }: Pick<WebPorts, 'tracker'>,
  leagueId: string,
  game: string,
): Promise<boolean> {
  return tracker.gameReadsOf(leagueId, ({ store }) => readGameShown(store, { gameId: game }));
}
