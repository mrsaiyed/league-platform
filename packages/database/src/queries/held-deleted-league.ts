// Whether an account was part of the scope's league, now that its owner has deleted it
// (step 2.133, O-10, T-619): its owner, or anyone with a role there not taken away. Only
// such a person is told the league was deleted; anyone else is told it is not found, as
// for a league that never was. A league that is not deleted answers false: this is never
// a way to read access to a league in use.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { listActiveGrantsOf } from './list-active-grants-of.ts';

export async function heldDeletedLeague(scope: LeagueScope, accountId: string): Promise<boolean> {
  // Bounded: one row, the league of the scope.
  const { rows } = await sql<{ owner_account_id: string }>`
    select owner_account_id from leagues
    where id = ${scope.leagueId} and deleted_at is not null
  `.execute(transactionOf(scope));
  const league = rows[0];
  if (league === undefined) return false;
  if (league.owner_account_id === accountId) return true;
  // The league's own grants, by the one fenced read every permission check makes.
  return (await listActiveGrantsOf(scope, accountId)).length > 0;
}
