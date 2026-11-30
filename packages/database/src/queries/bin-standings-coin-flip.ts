// Moves a season's coin flip in the scope's league to the bin (`deleted_at` set; the row
// stays, A-5), by the database's own clock, never the web server's, so the purge's 30
// days are the database's (step 2.91 review M2). False if it is not there or is already
// in the bin.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function binStandingsCoinFlip(
  scope: LeagueScope,
  seasonId: string,
  flipId: string,
): Promise<boolean> {
  const rows = await transactionOf(scope)
    .updateTable('standings_coin_flips')
    .set({ deleted_at: sql<Date>`now()` })
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', '=', flipId)
    .where('deleted_at', 'is', null)
    .returning('id')
    .execute();
  return rows.length === 1;
}
