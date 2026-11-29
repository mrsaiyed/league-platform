import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// Locks the transaction's own account row (`for key share`) for the rest of the
// transaction (T-713): erase_account locks the same row `for update` (0039), so an erasure
// not yet committed finishes first and one begun later waits for this transaction.
// Accepting a league takes it after the league row's lock and before reading the account's
// grants: the league row first, then the account's, everywhere. The row is the account's
// own (0005's accounts_own_account). False if it cannot be read.

export async function lockOwnAccount(scope: LeagueScope): Promise<boolean> {
  if (scope.accountId === null) return false;
  const { rows } = await sql<{ id: string }>`
    select id from public.accounts where id = ${scope.accountId} for key share
  `.execute(transactionOf(scope));
  return rows.length === 1;
}
