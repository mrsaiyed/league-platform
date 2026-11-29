// sessions.tidy (T7 §2, step 2.91, T-572): the nightly housekeeping of the sign-in store
// (0012). It forgets what can never be used again, as of `at`: codes and email-change
// codes past their time, proofs that ran out, locks that ended, counted code requests
// and guesses older than a day (every window that counts them is an hour or less, so
// none is still being counted), and sessions that were ended a day or more ago, with
// their renewing tokens (on delete cascade). A live session is never touched. Running it
// twice does no harm: the second run finds nothing left.
import { withSignInTransaction } from '../db/sign-in-transaction.ts';
import { signInTransactionOf } from '../db/sign-in-transaction.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';

/** How many rows of each kind one tidy removed. */
export type SignInTidyCounts = {
  readonly codes: number;
  readonly emailChanges: number;
  readonly proofs: number;
  readonly codeRequests: number;
  readonly guesses: number;
  readonly guessLocks: number;
  readonly sessions: number;
};

const dayMs = 24 * 60 * 60 * 1000;

export function tidySignInStore(db: DatabaseHandle, at: Date): Promise<SignInTidyCounts> {
  const dayBefore = new Date(at.getTime() - dayMs);
  return withSignInTransaction(db, async (scope) => {
    const trx = signInTransactionOf(scope);
    const removed = (rows: readonly { numDeletedRows: bigint }[]) =>
      Number(rows.reduce((sum, row) => sum + row.numDeletedRows, 0n));
    return {
      codes: removed(await trx.deleteFrom('sign_in.codes').where('expires_at', '<=', at).execute()),
      emailChanges: removed(
        await trx.deleteFrom('sign_in.email_changes').where('expires_at', '<=', at).execute(),
      ),
      proofs: removed(
        await trx.deleteFrom('sign_in.proofs').where('expires_at', '<=', at).execute(),
      ),
      codeRequests: removed(
        await trx.deleteFrom('sign_in.code_requests').where('asked_at', '<=', dayBefore).execute(),
      ),
      guesses: removed(
        await trx.deleteFrom('sign_in.guesses').where('counted_at', '<=', dayBefore).execute(),
      ),
      guessLocks: removed(
        await trx.deleteFrom('sign_in.guess_locks').where('locked_until', '<=', at).execute(),
      ),
      sessions: removed(
        await trx
          .deleteFrom('sign_in.sessions')
          .where('ended', '=', true)
          .where('last_active_at', '<=', dayBefore)
          .execute(),
      ),
    };
  });
}
