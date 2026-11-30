// The sign-in users an erasure queued for removal (step 2.133 part 2, T-695, 0041): the
// worker claims the due ones and settles each, through two owner-run functions, with no
// league and no account set. Ids only: the queue never holds an address.
import { sql } from 'kysely';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { transactionOf } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';

/** One sign-in user to remove, as the worker takes it. */
export type SignInRemoval = {
  readonly removalId: string;
  readonly userId: string;
  /** 1 on the first run, then 2, 3... */
  readonly attempt: number;
  /** A live account is still linked to the user: it is not removed (T-699). */
  readonly linked: boolean;
};

/** Takes up to `howMany` due removals, each held for `leaseSeconds` from other workers. */
export function claimSignInRemovals(
  db: DatabaseHandle,
  howMany: number,
  leaseSeconds: number,
): Promise<readonly SignInRemoval[]> {
  return withTransaction(db, {}, async (scope) => {
    const { rows } = await sql<{
      removal_id: string;
      user_id: string;
      attempt: number;
      linked: boolean;
    }>`
      select removal_id, user_id, attempt, linked
      from public.claim_sign_in_removals(${howMany}::integer, ${leaseSeconds}::integer)
    `.execute(transactionOf(scope));
    return rows.map((row) => ({
      removalId: row.removal_id,
      userId: row.user_id,
      attempt: Number(row.attempt),
      linked: row.linked === true,
    }));
  });
}

/** Removed (or already gone) ends it; anything else is tried again later, by a fixed code. */
export function settleSignInRemoval(
  db: DatabaseHandle,
  removalId: string,
  removed: boolean,
  errorCode: string,
): Promise<void> {
  return withTransaction(db, {}, async (scope) => {
    await sql`
      select public.settle_sign_in_removal(${removalId}::uuid, ${removed}, ${errorCode})
    `.execute(transactionOf(scope));
  });
}

/** How many removals wait, due or not: a count only, for the worker's log (T-702). */
export function signInRemovalsWaiting(db: DatabaseHandle): Promise<number> {
  return withTransaction(db, {}, async (scope) => {
    const { rows } = await sql<{ waiting: number }>`
      select public.sign_in_removals_waiting() as waiting
    `.execute(transactionOf(scope));
    return Number(rows[0]?.waiting ?? 0);
  });
}
