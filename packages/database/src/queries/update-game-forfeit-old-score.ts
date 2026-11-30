// Keeps the old site's score of a game it ruled a forfeit (S-218, T-806, step 2.259): set by
// a source transfer only, through keepForfeitOldScore, as two numbers, never typed text. The
// platform counts nothing of it; the game's page says so in fixed words.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/**
 * True when the game is there (not in the bin), is a forfeit nobody has corrected, and now
 * keeps the score. A forfeit with a correction row is an admin's ruling (every change of a
 * decided game writes one, S-7): the old site's score never goes back on it (M-A of the
 * 2.259 look).
 */
export async function updateGameForfeitOldScore(
  scope: LeagueScope,
  gameId: string,
  score: { readonly home: number; readonly away: number },
): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('games')
    .set({ forfeit_old_home_score: score.home, forfeit_old_away_score: score.away })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .where('status', '=', 'forfeit')
    .where('deleted_at', 'is', null)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('game_corrections')
            .select('game_corrections.id')
            // The game's own corrections: tied to the updated row, which names the league.
            .whereRef('game_corrections.league_id', '=', 'games.league_id')
            .whereRef('game_corrections.game_id', '=', 'games.id'),
        ),
      ),
    )
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
