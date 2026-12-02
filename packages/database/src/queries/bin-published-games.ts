// Moves games of a season of the scope's league to the bin, as a publication removes
// them (T-45); how many went. A game that is live or decided, or that the tracker has
// recorded anything for since it was last marked not started, or that was ever decided,
// stays (the database refuses such a game in the bin, migration 0016), so the count
// tells the caller if any was left.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function binPublishedGames(
  scope: LeagueScope,
  seasonId: string,
  gameIds: readonly string[],
): Promise<number> {
  if (gameIds.length === 0) return 0;
  const tx = transactionOf(scope);
  // In id order first, as the admin's bin of a walk-up locks a team's games
  // (lock-team-games.ts, step 2.278): one statement locks in no set order, so the two
  // could each hold a game the other waits for.
  // Bounded: lock of the named rows, the games of one season the admin picked to bin.
  await tx
    .selectFrom('games')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', 'in', [...gameIds])
    .orderBy('id')
    .forNoKeyUpdate()
    .execute();
  const rows = await tx
    .updateTable('games')
    .set({ deleted_at: sql<Date>`now()` })
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', 'in', [...gameIds])
    .where('deleted_at', 'is', null)
    .where('status', 'in', ['scheduled', 'postponed', 'cancelled'])
    .where(sql<boolean>`not public.game_scored_for_bin(games.league_id, games.id)`)
    .returning('id')
    .execute();
  return rows.length;
}
