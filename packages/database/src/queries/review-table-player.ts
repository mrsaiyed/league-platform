// The admin's review of a player added at a scorer's table (S-6, S-44, S-45, step 2.71):
// the person's name, the end of the review, or both, together or not at all, in one
// savepoint (in-savepoint.ts), and only while the entry still waits for review at the
// version the admin read (T-46; the database adds one to the version itself, 0002).
// Ending the review brings the season's unique-numbers rule to bear (0015): a number
// someone on the team wears comes back `jersey-taken`. Every table is filtered to the
// league (T-28).
import type { TableReview } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { constraintOf } from './constraint-of.ts';
import { inSavepoint } from './in-savepoint.ts';

export async function reviewTablePlayer(
  scope: LeagueScope,
  entryId: string,
  version: number,
  review: TableReview,
): Promise<number | 'jersey-taken' | undefined> {
  try {
    return await inSavepoint(scope, async () => {
      const tx = transactionOf(scope);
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
        await tx
          .updateTable('people')
          .set(name)
          .where('league_id', '=', scope.leagueId)
          .where('id', '=', entry.person_id)
          .where('deleted_at', 'is', null)
          .execute();
      }
      return entry.version;
    });
  } catch (error) {
    if (constraintOf(error)?.constraint === 'roster_entries_unique_jersey') return 'jersey-taken';
    throw error;
  }
}
