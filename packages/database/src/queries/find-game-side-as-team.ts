// The side a game keeps as a team (0043, step 2.233, T-770), or undefined when it keeps
// none: read alone, without the saved state, for the game's page and snapshot (T-771).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findGameSideAsTeam(
  scope: LeagueScope,
  gameId: string,
): Promise<'home' | 'away' | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('game_states')
    .select('side_as_team')
    .where('league_id', '=', scope.leagueId)
    .where('game_id', '=', gameId)
    .executeTakeFirst();
  const side = row?.side_as_team;
  return side === 'home' || side === 'away' ? side : undefined;
}
