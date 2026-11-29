// The league's owner and its open offer (O-7, 0042), read plainly for a screen: no lock,
// so drawing the hand-over page never waits on, or holds up, a command about the offer
// (those take lockLeagueOwnership, T-708). The same columns and the same answer.
import { sql } from 'kysely';
import type { OwnershipNow } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { ownershipOfRow, type OwnershipRow } from './lock-league-ownership.ts';

export async function readLeagueOwnership(scope: LeagueScope): Promise<OwnershipNow | undefined> {
  const { rows } = await sql<OwnershipRow>`
    select owner_account_id, ownership_offered_to_account_id, ownership_offered_at,
           ownership_offer_owner_stays_admin
    from public.leagues
    where id = ${scope.leagueId} and deleted_at is null`.execute(transactionOf(scope));
  return ownershipOfRow(rows[0]);
}
