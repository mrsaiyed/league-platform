// Erases the scope's league once its owner deleted it more than 30 days ago and at or
// before `cutoff` (O-10, step 2.133), through the owner-run purge_deleted_league (0039),
// which names the league set for the transaction itself and locks it first: its history
// through purge_league_history (T-220), every row it holds, and the league.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function purgeDeletedLeague(scope: LeagueScope, cutoff: Date): Promise<boolean> {
  const { rows } = await sql<{ purged: boolean }>`
    select public.purge_deleted_league(${cutoff.toISOString()}::timestamptz) as purged
  `.execute(transactionOf(scope));
  return rows[0]?.purged === true;
}
