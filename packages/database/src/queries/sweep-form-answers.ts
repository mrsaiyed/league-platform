// Removes the scope's league's form answers past their time (step 2.251, T-986): a notice
// nobody took, a kept answer past its ten minutes, a claim whose copy stopped answering.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function sweepFormAnswers(scope: LeagueScope): Promise<void> {
  await transactionOf(scope)
    .deleteFrom('form_answers')
    .where('league_id', '=', scope.leagueId)
    .where('expires_at', '<', sql<Date>`now()`)
    .execute();
}
