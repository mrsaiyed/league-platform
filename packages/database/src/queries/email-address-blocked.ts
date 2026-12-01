// Which block stops the scope's league's email to an address (0049, N-10, S-251): asked by
// its key through the owner-run function, never the table. A hard bounce blocks it for
// every league; a complaint only in the league whose mail was complained about. Null when
// neither does. The scope only gives the transaction (and its league).
import { sql } from 'kysely';
import type { EmailBlock } from '@srleagues/core';
import { transactionOf, type AppScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from '../db/email-address-key.ts';

export async function emailAddressBlocked(
  scope: AppScope,
  address: string,
): Promise<EmailBlock | null> {
  const answer = await sql<{
    block: string | null;
  }>`select public.email_address_blocked(${emailAddressKey(address)}) as block`.execute(
    transactionOf(scope),
  );
  const block = answer.rows[0]?.block ?? null;
  return block === 'bounced' || block === 'complained' ? block : null;
}
