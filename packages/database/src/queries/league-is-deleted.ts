// Whether the scope's league has been deleted by its owner and waits for the purge (step
// 2.133, O-10, T-626). The worker asks it before a job of that league, which then does
// nothing; a league that is not deleted, or not there, answers false.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function leagueIsDeleted(scope: LeagueScope): Promise<boolean> {
  // Bounded: one row, the league of the scope.
  const { rows } = await sql<{ id: string }>`
    select id from leagues
    where id = ${scope.leagueId} and deleted_at is not null
  `.execute(transactionOf(scope));
  return rows.length > 0;
}
