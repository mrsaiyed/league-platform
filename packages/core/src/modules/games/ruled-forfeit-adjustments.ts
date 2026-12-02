// A ruled forfeit counted as played (S-300) is set by two standings adjustments that name
// the game (0062). Reopening the game takes them off with the ruling (fix round 1 of lane
// 2.286, H1, decided by the lead), so a result recorded again is not flipped by them: both
// doors that reopen a game entered by hand call this before the standings follow the
// reopening in the same transaction. Each is logged as taken off, naming the game; the
// count is returned for the reopening's own entry.
import type { CommandContext } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import type { GamesStore } from './ports.ts';

export async function binRulingAdjustments(
  tx: { readonly games: Pick<GamesStore, 'binRuledForfeitAdjustments'> } & Parameters<
    typeof recordActivity
  >[0],
  context: CommandContext,
  gameId: string,
): Promise<number> {
  const binned = await tx.games.binRuledForfeitAdjustments(gameId);
  for (const adjustment of binned) {
    await recordActivity(tx, context, {
      action: 'standings.remove_adjustment',
      target: { type: 'season', id: adjustment.seasonId },
      details: { adjustment: adjustment.id, game: gameId },
    });
  }
  return binned.length;
}
