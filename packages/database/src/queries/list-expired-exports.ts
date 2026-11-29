// The scope's league's ready exports whose 24 hours ended at or before `now` (T-558), with
// the version each was read at, so the job marks each expired only if nothing changed it.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExpiredExports(
  scope: LeagueScope,
  now: Date,
): Promise<{ id: string; version: number }[]> {
  return transactionOf(scope)
    .selectFrom('exports')
    .select(['id', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('status', '=', 'ready')
    .where('expires_at', '<=', now)
    .orderBy('id')
    .execute();
}
