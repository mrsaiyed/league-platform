// sessions.tidy (T7 §2, step 2.91, T-572): the nightly housekeeping of the sign-in store
// (0012). It forgets what can never be used again, as of the database's own clock
// (`now()`, never the worker's, so a worker clock that runs ahead removes nothing early,
// 2.91 review L5): codes and email-change
// codes past their time, proofs that ran out, locks that ended, counted code requests
// and guesses older than a day (with the default settings every window that counts them
// is an hour or less, signInDefaults, so none is still being counted), and sessions that
// were ended a day or more ago, with their renewing tokens (on delete cascade). A live
// session is never touched: a session never signed out has no end time of its own (R-9:
// signed in until they sign out), so it stays however long it is idle. Running it
// twice does no harm: the second run finds nothing left.
import { sql } from 'kysely';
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

export function tidySignInStore(db: DatabaseHandle): Promise<SignInTidyCounts> {
  const at = sql<Date>`now()`;
  const dayBefore = sql<Date>`now() - interval '1 day'`;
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
