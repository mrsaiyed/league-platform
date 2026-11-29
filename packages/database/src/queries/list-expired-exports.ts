// The scope's league's ready exports whose 24 hours ended by the database's own clock
// (`now()`, never the caller's, so a clock that runs ahead expires nothing early; 2.91
// review L5; T-558), with the version each was read at, so the job marks each expired
// only if nothing changed it.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExpiredExports(
  scope: LeagueScope,
): Promise<{ id: string; version: number }[]> {
  return transactionOf(scope)
    .selectFrom('exports')
    .select(['id', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('status', '=', 'ready')
    .where('expires_at', '<=', sql<Date>`now()`)
    .orderBy('id')
    .execute();
}
