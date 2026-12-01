// Holds every game of a team of the scope's league until the transaction ends, in id
// order, with the lock a tracker batch takes on its game (lock-live-game.ts, T-111), and
// answers the status of one of them (step 2.71, fix 1). The admin's "Send to the bin"
// takes it before it reads a walk-up's box score lines: a batch that writes the player's
// first line either committed before (the line is read) or waits until the bin is done
// (and finds the player gone). Game rows only, after any account or league row a command
// holds (T-719's order: account rows first, then the league row). Undefined when the game
// is not one of the team's in the scope's league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function lockTeamGames(
  scope: LeagueScope,
  teamId: string,
  gameId: string,
): Promise<string | undefined> {
  const rows = await transactionOf(scope)
    .selectFrom('games')
    .select(['id', 'status'])
    .where('league_id', '=', scope.leagueId)
    .where((eb) => eb.or([eb('home_team_id', '=', teamId), eb('away_team_id', '=', teamId)]))
    .orderBy('id')
    .forNoKeyUpdate()
    .execute();
  return rows.find((row) => row.id === gameId)?.status;
}
