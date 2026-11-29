// Opens the owner's offer to hand the league over (O-7, 0042) while none is open, at the
// database's own clock: false if one is open (a league has at most one).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function openOwnershipOffer(
  scope: LeagueScope,
  toAccountId: string,
  ownerStaysAdmin: boolean,
): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`
    update public.leagues
    set ownership_offered_to_account_id = ${toAccountId},
        ownership_offered_at = now(),
        ownership_offer_owner_stays_admin = ${ownerStaysAdmin}
    where id = ${scope.leagueId} and ownership_offered_to_account_id is null
    returning id`.execute(transactionOf(scope));
  return rows.length === 1;
}
