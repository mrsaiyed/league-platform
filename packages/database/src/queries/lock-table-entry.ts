// Holds a roster entry of the scope's league until the transaction ends (FOR UPDATE, as
// the delete that may follow needs) and answers whether it still waits for review at the
// version the admin read (step 2.278): the admin's "Send to the bin" takes it after the
// team's games (lock-team-games.ts) and before the person (lock-row-to-bin.ts), the
// order of the table's rename and the admin's review (entry, then person). A Confirm or
// a rename that committed since the admin's read is seen here, so the bin is refused
// rather than taking a player another admin was just told was confirmed.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function lockTableEntry(
  scope: LeagueScope,
  entryId: string,
  version: number,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('roster_entries')
    .select(['version', 'needs_review'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', entryId)
    .forUpdate()
    .executeTakeFirst();
  return row !== undefined && row.needs_review && row.version === version;
}
