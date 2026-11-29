// Holds the scope's league's export lock for the rest of the transaction (T-563): an
// export's build takes it before it reads, and empty_person_in_place (0036) takes the same
// key, shared, so a build and an erasure of the same league never interleave. Erasures do
// not wait on each other (shared); builds of one league are one at a time. The key is the
// league's id under a fixed name, written the same way here and in 0036.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function lockExportBuild(scope: LeagueScope): Promise<void> {
  await sql`select pg_advisory_xact_lock(hashtextextended('league_exports:' || ${scope.leagueId}::uuid::text, 0))`.execute(
    transactionOf(scope),
  );
}
