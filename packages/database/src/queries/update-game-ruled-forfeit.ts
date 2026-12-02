// Keeps which team the old site ruled a played game a forfeit against (S-300, T-940, step
// 2.287): set by a source transfer only, through keepRuledForfeit, on a final game nobody
// has corrected; its numbers count as played and its page says it was ruled a forfeit.
// Any change of the result clears it (updateGameResult).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** True when the game is there (not in the bin), final, uncorrected, and now keeps the ruling. */
export async function updateGameRuledForfeit(
  scope: LeagueScope,
  gameId: string,
  forfeitingTeamId: string,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('games')
    .set({ ruled_forfeit_team_id: forfeitingTeamId })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .where('status', '=', 'final')
    .where('deleted_at', 'is', null)
    .where(({ eb, or }) =>
      or([eb('home_team_id', '=', forfeitingTeamId), eb('away_team_id', '=', forfeitingTeamId)]),
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('game_corrections')
            .select('game_corrections.id')
            .whereRef('game_corrections.league_id', '=', 'games.league_id')
            .whereRef('game_corrections.game_id', '=', 'games.id'),
        ),
      ),
    )
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
