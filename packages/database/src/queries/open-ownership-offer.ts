// Opens the owner's offer to hand the league over (O-7, 0042) while none is open, at the
// database's own clock: false if one is open (a league has at most one). An offer to an
// account no longer an admin of the whole league is not open (T-715): this replaces it.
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
    where id = ${scope.leagueId}
      and (ownership_offered_to_account_id is null or not exists (
        select 1 from public.role_grants g
        where g.league_id = ${scope.leagueId}
          and g.account_id = leagues.ownership_offered_to_account_id
          and g.role = 'admin' and g.scope_type = 'league' and g.revoked_at is null
      ))
    returning id`.execute(transactionOf(scope));
  return rows.length === 1;
}
