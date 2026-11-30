import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// The first lock every command about a league's owner takes (T-719): the transaction's
// own account row and the row of its league's owner, `for key share` in id order, through
// 0042's lock_ownership_accounts (the account fence hides the owner's row). erase_account
// locks an account row `for update` before any league row (0039), so the one order is
// account rows first, then the league row (lockLeagueOwnership): an erasure of either
// account and the command run one after the other, never each waiting on the other.
// Answers the owner read before the league row was locked (the caller checks it is still
// the owner once it is), or undefined with no account, no such league or a row missing.

export async function lockOwnershipAccounts(scope: LeagueScope): Promise<string | undefined> {
  if (scope.accountId === null) return undefined;
  const { rows } = await sql<{ owner: string | null }>`
    select public.lock_ownership_accounts() as owner
  `.execute(transactionOf(scope));
  return rows[0]?.owner ?? undefined;
}
