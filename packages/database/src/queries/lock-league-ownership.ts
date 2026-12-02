// The league's owner and its open offer to hand it over (O-7, 0042), the league row
// locked for the rest of the transaction (T-708): every command about the offer takes
// it, so two of them on one league run one after the other. The second lock such a
// command takes, after the account rows' (lockOwnershipAccounts, T-719). FOR NO KEY
// UPDATE, as lock-league-row.ts says why (T-403): FOR UPDATE would also hold up every
// insert of a row pointing at the league, such as the activity row a removal of someone's
// access writes while it holds that grant row, and they would wait in turn. Raw SQL while the
// generated schema types wait for 0040 and 0041 (Learned (eg)); the columns are 0042's.
import { sql } from 'kysely';
import type { OwnershipNow } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** A league row's owner and offer columns (0042). */
export type OwnershipRow = {
  owner_account_id: string;
  ownership_offered_to_account_id: string | null;
  ownership_offered_at: Date | null;
  ownership_offer_owner_stays_admin: boolean | null;
  /** Whether the account the offer names is an admin of the whole league in force. */
  offer_named_is_admin: boolean;
};

export async function lockLeagueOwnership(scope: LeagueScope): Promise<OwnershipNow | undefined> {
  // Bounded: lock of the named rows, the league of the scope (one row).
  const { rows } = await sql<OwnershipRow>`
    select l.owner_account_id, l.ownership_offered_to_account_id, l.ownership_offered_at,
           l.ownership_offer_owner_stays_admin,
           exists (
             select 1 from public.role_grants g
             where g.league_id = ${scope.leagueId}
               and g.account_id = l.ownership_offered_to_account_id
               and g.role = 'admin' and g.scope_type = 'league' and g.revoked_at is null
           ) as offer_named_is_admin
    from public.leagues l
    where l.id = ${scope.leagueId} and l.deleted_at is null
    for no key update of l`.execute(transactionOf(scope));
  return ownershipOfRow(rows[0]);
}

/**
 * The owner and the open offer a row holds; undefined for no row. An offer to an account
 * that is no longer an admin of the whole league (its access removed, or the account
 * erased) is read as none (T-715): it can never be accepted.
 */
export function ownershipOfRow(row: OwnershipRow | undefined): OwnershipNow | undefined {
  if (row === undefined) return undefined;
  const to = row.ownership_offered_to_account_id;
  return {
    ownerAccountId: row.owner_account_id,
    offer:
      to === null || row.ownership_offered_at === null || !row.offer_named_is_admin
        ? null
        : {
            toAccountId: to,
            offeredAt: new Date(row.ownership_offered_at).toISOString(),
            ownerStaysAdmin: row.ownership_offer_owner_stays_admin === true,
          },
  };
}
