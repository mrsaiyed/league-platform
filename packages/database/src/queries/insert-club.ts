// Makes a school (a club, T3 §4) of the scope's league (step 2.353, fix 1, S-428). The
// short name is unique among the league's schools not in the bin (0070's clubs_slug_key):
// a repeat comes back as 'slug-taken', and the transaction is then unusable: the caller
// rolls it back.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { constraintOf } from './constraint-of.ts';

/** The new school's id, or 'slug-taken'. */
export async function insertClub(
  scope: LeagueScope,
  club: { readonly name: string; readonly slug: string },
): Promise<string | 'slug-taken'> {
  try {
    const row = await transactionOf(scope)
      .insertInto('clubs')
      .values({ league_id: scope.leagueId, name: club.name, slug: club.slug })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  } catch (error) {
    if (constraintOf(error)?.constraint === 'clubs_slug_key') return 'slug-taken';
    throw error;
  }
}
