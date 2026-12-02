// A game of a sport with no tracker (step 2.291, P7 §5.2, S-285): it takes its final score
// only. Live scoring and a box score are refused for it, whatever its season's "How games
// are recorded" says, since no tracker or sheet exists for its sport.
import { isFinalScoreOnly } from '@srleagues/contracts';
import type { GamesStore } from './ports.ts';

/** Whether the season's program is of a sport that takes the final score only. */
export async function seasonFinalScoreOnly(
  tx: { readonly games: Pick<GamesStore, 'findSeason'> },
  seasonId: string,
): Promise<boolean> {
  return isFinalScoreOnly((await tx.games.findSeason(seasonId))?.sportKey);
}
