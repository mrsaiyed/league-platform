// Lifts the block on an address once its owner fixed or re-confirmed it (0049, N-10);
// whether one was there. By its key, through the owner-run function.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from './email-address-key.ts';

export async function unblockEmailAddress(scope: LeagueScope, address: string): Promise<boolean> {
  const answer = await sql<{
    removed: boolean;
  }>`select public.unblock_email_address(${emailAddressKey(address)}) as removed`.execute(
    transactionOf(scope),
  );
  return answer.rows[0]?.removed === true;
}
