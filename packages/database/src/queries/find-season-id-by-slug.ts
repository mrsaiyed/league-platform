// A program's season of the scope's league with this short name, not in the bin: the season
// an unfinished set-up made, which choosing the kind again reuses (step 2.269, fix 1).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findSeasonIdBySlug(
  scope: LeagueScope,
  programId: string,
  slug: string,
): Promise<string | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('program_id', '=', programId)
    .where('slug', '=', slug)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row?.id;
}
