// The scope's league's ready exports whose 24 hours ended at or before `now` and by the
// database's own clock (the earlier of the two, so a caller's clock that runs ahead expires
// nothing early; 2.91 review L5; T-558, T-587), with the version each was read at, so the
// job marks each expired only if nothing changed it.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExpiredExports(
  scope: LeagueScope,
  now: Date,
): Promise<{ id: string; version: number }[]> {
  // Bounded: the league's expired exports, a few a season, cleared as they are found.
  return transactionOf(scope)
    .selectFrom('exports')
    .select(['id', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('status', '=', 'ready')
    .where('expires_at', '<=', sql<Date>`least(${now}::timestamptz, now())`)
    .orderBy('id')
    .execute();
}
