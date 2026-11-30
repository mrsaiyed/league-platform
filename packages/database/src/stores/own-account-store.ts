// Core's OwnAccountStore (step 2.133 part 2, O-11, S-150): each method one transaction
// set to the account only, no league (T-23), through my_owned_leagues and erase_account.
import type { OwnAccountStore, OwnedLeague, OwnedLeagues } from '@srleagues/core';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { AppScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { eraseAccount } from '../queries/erase-account.ts';
import { listMyOwnedLeagues } from '../queries/list-my-owned-leagues.ts';

async function ownedIn(scope: AppScope): Promise<OwnedLeagues> {
  const rows = await listMyOwnedLeagues(scope);
  const named = (deleted: boolean): OwnedLeague[] =>
    rows
      .filter((row) => row.deleted === deleted)
      .map(({ leagueId, slug, name }) => ({ leagueId, slug, name }));
  return { running: named(false), restorable: named(true) };
}

export function ownAccountStore(db: DatabaseHandle): OwnAccountStore {
  return {
    ownedLeagues: (accountId) => withTransaction(db, { accountId }, ownedIn),
    erase: (accountId) =>
      withTransaction(db, { accountId }, async (scope) => {
        // Read before: the erasure moves a deleted league's deleted_at (S-150).
        const before = await ownedIn(scope);
        if ((await eraseAccount(scope)) === 'erased') {
          return { kind: 'erased', endedRestore: before.restorable };
        }
        // Read again: a hand-over that committed while the erasure waited is named (T-693).
        return { kind: 'owns-a-league', leagues: (await ownedIn(scope)).running };
      }),
  };
}
