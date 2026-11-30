// T-780 (step 2.230): holds one person, team, division, venue or court of the scope's league
// `FOR NO KEY UPDATE` until the transaction ends, taken by a save that puts it in the bin
// before it reads whether anything live names it. A save that makes something point at
// the row holds it `FOR SHARE` first (`lock-rows-shared.ts`), which conflicts with this
// lock, so one of the two waits and reads what the other committed. Not FOR UPDATE: a
// row that only points at this one (a play naming a player, an activity row) takes a
// key-share lock, which this lock does not hold up.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The tables whose rows a remove puts in the bin while others may point at them. */
export type GuardedTable = 'people' | 'teams' | 'divisions' | 'venues' | 'courts';

/** False if the row is not in the scope's league. */
export async function lockRowToBin(
  scope: LeagueScope,
  table: GuardedTable,
  id: string,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom(table)
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', id)
    .forNoKeyUpdate()
    .executeTakeFirst();
  return row !== undefined;
}
