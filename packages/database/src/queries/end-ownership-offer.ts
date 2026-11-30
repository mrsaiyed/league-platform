// Ends the open offer to hand the league over (withdrawn, declined, or its admin left),
// only while it names `toAccountId` (O-7, 0042): false if it does not.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function endOwnershipOffer(scope: LeagueScope, toAccountId: string): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`
    update public.leagues
    set ownership_offered_to_account_id = null,
        ownership_offered_at = null,
        ownership_offer_owner_stays_admin = null
    where id = ${scope.leagueId} and ownership_offered_to_account_id = ${toAccountId}
    returning id`.execute(transactionOf(scope));
  return rows.length === 1;
}
