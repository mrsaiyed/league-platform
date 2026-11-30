// Keeps the old site's score of a game it ruled a forfeit (S-218, T-806, step 2.259): set by
// a source transfer only, through keepForfeitOldScore, as two numbers, never typed text. The
// platform counts nothing of it; the game's page says so in fixed words.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** True when the game is there (not in the bin), is a forfeit, and now keeps the score. */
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
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
