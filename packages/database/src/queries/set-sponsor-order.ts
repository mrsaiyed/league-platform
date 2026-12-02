// Puts a sponsor at a place in its season's order, in the scope's league (step 2.283). The
// table's update trigger gives the row a new version (T-46), so a move from a page read
// before it is refused (changed since read).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function setSponsorOrder(
  scope: LeagueScope,
  sponsorId: string,
  sortOrder: number,
): Promise<void> {
  await transactionOf(scope)
    .updateTable('sponsors')
    .set({ sort_order: sortOrder })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', sponsorId)
    .where('removed_at', 'is', null)
    .execute();
}
