// Whether an address is blocked (0049, N-10): asked by its key through the owner-run
// function, never the table. A platform answer: an address that bounced bounces for every
// league. The scope only gives the transaction: a league's or an account's.
import { sql } from 'kysely';
import { transactionOf, type AppScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from './email-address-key.ts';

export async function emailAddressBlocked(scope: AppScope, address: string): Promise<boolean> {
  const answer = await sql<{
    blocked: boolean;
  }>`select public.email_address_blocked(${emailAddressKey(address)}) as blocked`.execute(
    transactionOf(scope),
  );
  return answer.rows[0]?.blocked === true;
}
