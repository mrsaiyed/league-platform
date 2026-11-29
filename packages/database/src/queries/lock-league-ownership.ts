// The league's owner and its open offer to hand it over (O-7, 0042), the league row
// locked for the rest of the transaction (T-708): every command about the offer takes
// this first, so two of them on one league run one after the other. Raw SQL while the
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
};

export async function lockLeagueOwnership(scope: LeagueScope): Promise<OwnershipNow | undefined> {
  const { rows } = await sql<OwnershipRow>`
    select owner_account_id, ownership_offered_to_account_id, ownership_offered_at,
           ownership_offer_owner_stays_admin
    from public.leagues
    where id = ${scope.leagueId} and deleted_at is null
    for update`.execute(transactionOf(scope));
  return ownershipOfRow(rows[0]);
}

/** The owner and the open offer a row holds; undefined for no row. */
export function ownershipOfRow(row: OwnershipRow | undefined): OwnershipNow | undefined {
  if (row === undefined) return undefined;
  const to = row.ownership_offered_to_account_id;
  return {
    ownerAccountId: row.owner_account_id,
    offer:
      to === null || row.ownership_offered_at === null
        ? null
        : {
            toAccountId: to,
            offeredAt: new Date(row.ownership_offered_at).toISOString(),
            ownerStaysAdmin: row.ownership_offer_owner_stays_admin === true,
          },
  };
}
