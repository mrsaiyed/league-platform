// Every league's id, for the worker's nightly timer (step 2.91, T-569): it queues one
// bin.empty job per league. The one read past the league fence the timer makes, through
// the owner-run public.league_ids_for_nightly_jobs (0037), which answers ids only, in a
// fixed order, never a name or a status. Opened with no league and no account.
import { sql } from 'kysely';
import { transactionOf, type AppScope } from '../db/transaction-scope.ts';

export async function listLeagueIdsForNightly(scope: AppScope): Promise<string[]> {
  // Bounded: one id a league, and the nightly run needs every one; page it when leagues number in the tens of thousands.
  const { rows } = await sql<{ id: string }>`
    select id from public.league_ids_for_nightly_jobs() as id
  `.execute(transactionOf(scope));
  return rows.map((row) => row.id);
}
