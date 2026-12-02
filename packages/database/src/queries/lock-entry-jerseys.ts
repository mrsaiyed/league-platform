// Takes the season's jersey lock (0015's advisory lock) for a roster entry's team in the
// scope's league, until the transaction ends (step 2.278, fix 1). Every write of a
// player added at the scorer's table takes it before the entry's row, as an add that
// counts as confirmed does (0015) and as an admin's Confirm does (review-table-player.ts):
// whatever order a tracker batch's adds, renames and take-offs come in, it never holds an
// entry while waiting for the jersey lock a Confirm holds while waiting for that entry.
// Answers whether it found the entry: false, and nothing locked, when it is not one of the
// league's.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function lockEntryJerseys(scope: LeagueScope, entryId: string): Promise<boolean> {
  const locked =
    // Bounded: lock of the named rows, one roster entry's season (one row).
    await sql`select pg_advisory_xact_lock(hashtextextended('roster_jerseys:' || t.season_id::text, 0))
    from public.roster_entries r
    join public.teams t on t.league_id = r.league_id and t.id = r.team_id
    where r.league_id = ${scope.leagueId} and r.id = ${entryId}`.execute(transactionOf(scope));
  return locked.rows.length > 0;
}
