// Whether a game of the scope's league carries the "day not recorded" mark (S-216).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findGameDayNotRecorded(scope: LeagueScope, gameId: string): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('games')
    .select('day_not_recorded')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .executeTakeFirst();
  return row?.day_not_recorded === true;
}
