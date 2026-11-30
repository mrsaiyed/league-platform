// T-780 (step 2.230): holds the two teams and the court a game of the scope's league names
// `FOR SHARE` until the transaction ends, teams before courts, each in id order, taken by a
// save that gives a game its place on the schedule back (restore_game, put_game_back)
// before it reads whether one of them is in the bin; see `lock-rows-shared.ts`. Only rows
// outside the bin are held. Nothing is held for a game that is not in the scope's league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { lockRowsShared } from './lock-rows-shared.ts';

export async function lockGamePartsShared(scope: LeagueScope, gameId: string): Promise<void> {
  const game = await transactionOf(scope)
    .selectFrom('games')
    .select(['home_team_id', 'away_team_id', 'court_id'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .executeTakeFirst();
  if (game === undefined) return;
  await lockRowsShared(scope, 'teams', [game.home_team_id, game.away_team_id]);
  await lockRowsShared(scope, 'courts', game.court_id === null ? [] : [game.court_id]);
}
