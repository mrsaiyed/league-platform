// What a game of the scope's league carries from a transfer of history (step 2.259): the
// "day not recorded" mark (S-216), and the old site's score of a game it ruled a forfeit
// (S-218), given only while the game is still a forfeit (an admin who reopens it and
// records it as played has no note left).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type GameTransferNotes = {
  readonly dayNotRecorded: boolean;
  readonly forfeitOldScore: { readonly home: number; readonly away: number } | null;
  /** A played game the old site ruled a forfeit, counted as played (S-300), while it is final. */
  readonly ruledForfeitCounted: boolean;
};

export async function findGameTransferNotes(
  scope: LeagueScope,
  gameId: string,
): Promise<GameTransferNotes> {
  const row = await transactionOf(scope)
    .selectFrom('games')
    .select([
      'day_not_recorded',
      'status',
      'forfeit_old_home_score',
      'forfeit_old_away_score',
      'ruled_forfeit_team_id',
    ])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .executeTakeFirst();
  const home = row?.forfeit_old_home_score ?? null;
  const away = row?.forfeit_old_away_score ?? null;
  return {
    dayNotRecorded: row?.day_not_recorded === true,
    forfeitOldScore:
      row?.status === 'forfeit' && home !== null && away !== null ? { home, away } : null,
    ruledForfeitCounted: row?.status === 'final' && row.ruled_forfeit_team_id !== null,
  };
}
