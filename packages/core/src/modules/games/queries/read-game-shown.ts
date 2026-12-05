// Whether a game's public page shows the game (step 2.217 part 2, T-988; review): the two
// reads of the page (readGameSnapshot, readGamePage) refuse a game only as not found, and
// only when it is not in the store handed over, is in the bin, or one of its two teams is
// not there. This asks exactly that, by two small reads, without the plays, lines and
// people the page reads: the proxy asks it before every whole game page, a live game's
// "Show newer plays" included. Should the page's reads ever refuse more, this says "shown"
// and the page refuses as before (no status from the proxy): never a 404 for a shown game.
import type { GamesReadStore } from '../read-ports.ts';

export async function readGameShown(
  store: Pick<GamesReadStore, 'findGame' | 'teams'>,
  input: { readonly gameId: string },
): Promise<boolean> {
  const game = await store.findGame(input.gameId);
  if (game === undefined || game.binned) return false;
  const teams = await store.teams([game.homeTeamId, game.awayTeamId]);
  const has = (id: string): boolean => teams.some((team) => team.id === id);
  return has(game.homeTeamId) && has(game.awayTeamId);
}
