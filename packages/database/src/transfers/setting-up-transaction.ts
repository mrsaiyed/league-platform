// The transaction a transfer's writes run in (step 2.269, fix 3, H2 and Low 5): each command
// that succeeds also marks the league set up, in that same transaction, so a league holding
// transferred rows is never offered the set-up, and a write that fails (rolled back) leaves
// no mark. Marked once: a league already set up is not changed again (its version stays).
import type { CommandTx, TransactionRunner } from '@srleagues/core';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { findLeagueSetup } from '../queries/find-league-setup.ts';
import { updateLeagueSetup } from '../queries/update-league-setup.ts';

export function settingUpTransaction<Tx extends CommandTx>(
  db: DatabaseHandle,
  makeTx: (scope: LeagueScope) => Tx,
): TransactionRunner<Tx> {
  return (context, work) =>
    withTransaction(
      db,
      { leagueId: context.leagueId, accountId: context.accountId ?? undefined },
      async (scope) => {
        const result = await work(makeTx(scope));
        if ((await findLeagueSetup(scope))?.setUpAt === null) {
          await updateLeagueSetup(scope, { setUp: true });
        }
        return result;
      },
    );
}
