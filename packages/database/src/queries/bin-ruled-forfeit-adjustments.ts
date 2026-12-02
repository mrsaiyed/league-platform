// Moves the standings adjustments that set a game's ruled forfeit (S-300, 0062) in the
// scope's league to the bin, for a reopening of that game (fix round 1 of lane 2.286, H1),
// by the database's own clock as every bin is. The ones moved, with their season.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function binRuledForfeitAdjustments(
  scope: LeagueScope,
  gameId: string,
): Promise<readonly { readonly id: string; readonly seasonId: string }[]> {
  const rows = await transactionOf(scope)
    .updateTable('standings_adjustments')
    .set({ deleted_at: sql<Date>`now()` })
    .where('league_id', '=', scope.leagueId)
    .where('ruled_forfeit_game_id', '=', gameId)
    .where('deleted_at', 'is', null)
    .returning(['id', 'season_id'])
    .execute();
  return rows
    .map((row) => ({ id: row.id, seasonId: row.season_id }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
