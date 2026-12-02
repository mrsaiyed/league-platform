// Whether a game of the scope's league has ever had the standings adjustments that set its
// ruled forfeit (S-300, 0064), in the bin or not, so a transfer's re-run never adds them
// again (fix round 1 of lane 2.286, M1). One emptied from the bin is gone: the game's kept
// ruling (games.ruled_forfeit_team_id) is what stops a re-run then (source-transfer.ts).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findRuledForfeitAdjustment(
  scope: LeagueScope,
  gameId: string,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('standings_adjustments')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('ruled_forfeit_game_id', '=', gameId)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
