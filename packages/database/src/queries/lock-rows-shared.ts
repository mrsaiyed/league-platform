// T-780 (step 2.230): holds the named people, teams, divisions, venues or courts of the scope's
// league `FOR SHARE` until the transaction ends, taken by a save that makes something
// point at them (a roster place, a game, a team's division) before it reads whether they
// are in the bin. A remove holds its row `FOR NO KEY UPDATE` (`lock-row-to-bin.ts`), which
// conflicts with this lock: one of the two waits. Two such saves never wait on each other.
// Only rows outside the bin are held, in id order, so two saves holding several rows take
// them in one order. Never taken on a public read.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import type { GuardedTable } from './lock-row-to-bin.ts';

/** The ids now held: those of the scope's league not in the bin. */
export async function lockRowsShared(
  scope: LeagueScope,
  table: GuardedTable,
  ids: readonly string[],
): Promise<readonly string[]> {
  if (ids.length === 0) return [];
  const rows = await transactionOf(scope)
    .selectFrom(table)
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', 'in', [...new Set(ids)])
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .forShare()
    .execute();
  return rows.map((row) => row.id);
}
