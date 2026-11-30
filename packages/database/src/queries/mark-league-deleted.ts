// Marks the scope's league deleted by its owner (O-10, step 2.133), only if it is still
// at `version` and not already deleted: `deleted_at` by the database's own clock, so the
// 30 days are the database's, and who deleted it; an open offer to hand the league over
// ends with it, so a restore by our staff brings none back (T-715). Nothing else is
// changed (0039).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The league's new version, or undefined if it moved on, is deleted or is out of sight. */
export async function markLeagueDeleted(
  scope: LeagueScope,
  version: number,
  accountId: string,
): Promise<number | undefined> {
  const { rows } = await sql<{ version: number }>`
    update leagues
    set deleted_at = now(), deleted_by_account_id = ${accountId}::uuid,
        ownership_offered_to_account_id = null, ownership_offered_at = null,
        ownership_offer_owner_stays_admin = null
    where id = ${scope.leagueId} and version = ${version} and deleted_at is null
    returning version
  `.execute(transactionOf(scope));
  return rows[0]?.version;
}
