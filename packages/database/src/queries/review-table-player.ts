// The admin's review of a player added at a scorer's table (S-6, S-44, S-45, step 2.71):
// the person's name, the end of the review, or both, together or not at all, in one
// savepoint (in-savepoint.ts), and only while the entry still waits for review at the
// version the admin read (T-46; the database adds one to the version itself, 0002).
// Ending the review brings the season's unique-numbers rule to bear (0015): a number
// someone on the team wears comes back `jersey-taken`. Every table is filtered to the
// league (T-28).
//
// Locks (step 2.278): a Confirm takes the season's jersey lock (0015's advisory lock)
// before the entry, the order a tracker batch takes them in (an add that counts as
// confirmed takes the jersey lock, then a rename takes the entry), so the two never
// wait on each other in turn. A name for a person already in the bin is not saved, and
// nothing is: undefined, as for an entry that moved on.
import type { TableReview } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { constraintOf } from './constraint-of.ts';
import { inSavepoint } from './in-savepoint.ts';

/** Thrown inside the savepoint so the review is undone with it. */
const personInBin = new Error('review-table-player: the person is in the bin.');

export async function reviewTablePlayer(
  scope: LeagueScope,
  entryId: string,
  version: number,
  review: TableReview,
): Promise<number | 'jersey-taken' | undefined> {
  try {
    return await inSavepoint(scope, async () => {
      const tx = transactionOf(scope);
      if (review.confirm) {
        await sql`select pg_advisory_xact_lock(hashtextextended('roster_jerseys:' || t.season_id::text, 0))
          from public.roster_entries r
          join public.teams t on t.league_id = r.league_id and t.id = r.team_id
          where r.league_id = ${scope.leagueId} and r.id = ${entryId}`.execute(tx);
      }
      const entry = await tx
        .updateTable('roster_entries')
        .set(review.confirm ? { needs_review: false } : { version })
        .where('league_id', '=', scope.leagueId)
        .where('id', '=', entryId)
        .where('version', '=', version)
        .where('needs_review', '=', true)
        .returning(['version', 'person_id'])
        .executeTakeFirst();
      if (entry === undefined) return undefined;
      const name = {
        ...(review.firstName === undefined ? {} : { first_name: review.firstName }),
        ...(review.lastName === undefined ? {} : { last_name: review.lastName }),
      };
      if (Object.keys(name).length > 0) {
        const named = await tx
          .updateTable('people')
          .set(name)
          .where('league_id', '=', scope.leagueId)
          .where('id', '=', entry.person_id)
          .where('deleted_at', 'is', null)
          .executeTakeFirst();
        if (named.numUpdatedRows === 0n) throw personInBin;
      }
      return entry.version;
    });
  } catch (error) {
    if (error === personInBin) return undefined;
    if (constraintOf(error)?.constraint === 'roster_entries_unique_jersey') return 'jersey-taken';
    throw error;
  }
}
