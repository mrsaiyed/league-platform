// Moves the address of the account set for the transaction once the sign-in service has
// confirmed a change of email (T-73, T-256, T-458), through the narrow function
// public.change_own_email (0032), the only way accounts.email changes. `taken`: another
// account holds the address, and nothing changed. A changed address was just proved by
// the code its owner received there, so a block on it is lifted (N-10 "until fixed",
// S-251), in the same transaction; and the delivery rows of the address it held before
// stop keeping that address's key, wherever no other account or pending invitation of the
// row's league uses it (T-875).
import { sql } from 'kysely';
import { transactionOf, type AppScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from '../db/email-address-key.ts';

export type ChangeOwnEmailAnswer = 'changed' | 'taken';

const answers: readonly ChangeOwnEmailAnswer[] = ['changed', 'taken'];

export async function changeOwnEmail(
  scope: AppScope,
  email: string,
): Promise<ChangeOwnEmailAnswer> {
  if (scope.accountId === null) {
    throw new Error('changeOwnEmail needs a transaction opened for an account.');
  }
  // Bounded: one row, the signed-in account's own.
  const before = await sql<{ email: string }>`
    select email from public.accounts where id = ${scope.accountId}
  `.execute(transactionOf(scope));
  const { rows } = await sql<{ answer: string }>`
    select public.change_own_email(${email}) as answer
  `.execute(transactionOf(scope));
  const answer = answers.find((known) => known === rows[0]?.answer);
  if (answer === undefined) {
    throw new Error(`change_own_email answered ${String(rows[0]?.answer)}.`);
  }
  if (answer === 'changed') {
    // Every block on the new address goes, the account-wide bounce and each league's
    // complaint, through the owner-run public.unblock_email_address (0049, T-885).
    await sql`select public.unblock_email_address(${emailAddressKey(email)})`.execute(
      transactionOf(scope),
    );
    const former = before.rows[0]?.email ?? null;
    await sql`select public.forget_former_email_key(${former})`.execute(transactionOf(scope));
  }
  return answer;
}
