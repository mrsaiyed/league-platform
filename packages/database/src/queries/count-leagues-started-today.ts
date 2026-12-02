// How many leagues the scope's account started itself in the last 24 hours (step 2.289,
// T-923), through public.leagues_started_today (0052), which first takes that account's
// starting lock for the rest of the transaction: two starts at once by one person count one
// after the other, so neither slips past the day's limit.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function countLeaguesStartedToday(scope: LeagueScope): Promise<number> {
  if (scope.accountId === null) {
    throw new Error('countLeaguesStartedToday needs a transaction opened for an account.');
  }
  const { rows } = await sql<{ started: number }>`
    select public.leagues_started_today() as started
  `.execute(transactionOf(scope));
  return rows[0]?.started ?? 0;
}
