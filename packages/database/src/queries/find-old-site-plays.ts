// A game's plays from the old site (step 2.284, T-936), or undefined when it has none: the
// platform's play words, each player by a person id of the league or null, never a name.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findOldSitePlays(
  scope: LeagueScope,
  gameId: string,
): Promise<readonly unknown[] | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('old_site_plays')
    .select('plays')
    .where('league_id', '=', scope.leagueId)
    .where('game_id', '=', gameId)
    .executeTakeFirst();
  return Array.isArray(row?.plays) ? (row.plays as unknown[]) : undefined;
}
