// The league's owner and its open offer (O-7, 0042), read plainly for a screen: no lock,
// so drawing the hand-over page never waits on, or holds up, a command about the offer
// (those take lockLeagueOwnership, T-708). The same columns and the same answer.
import { sql } from 'kysely';
import type { OwnershipNow } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { ownershipOfRow, type OwnershipRow } from './lock-league-ownership.ts';

export async function readLeagueOwnership(scope: LeagueScope): Promise<OwnershipNow | undefined> {
  // Bounded: one row, the league of the scope.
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
    where l.id = ${scope.leagueId} and l.deleted_at is null`.execute(transactionOf(scope));
  return ownershipOfRow(rows[0]);
}
