// A game's saved engine state in the scope's league (T3 §8 `game_states`) with the last
// event it applied and the side it keeps as a team (0043, T-770), or undefined if the
// game has none yet.
import type { SavedGameState } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findSavedGameState(
  scope: LeagueScope,
  gameId: string,
): Promise<SavedGameState | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('game_states')
    .select(['seq', 'state', 'side_as_team'])
    .where('league_id', '=', scope.leagueId)
    .where('game_id', '=', gameId)
    .executeTakeFirst();
  if (row === undefined) return undefined;
  const side = row.side_as_team;
  return side === 'home' || side === 'away'
    ? { seq: row.seq, state: row.state, sideAsTeam: side }
    : { seq: row.seq, state: row.state };
}
