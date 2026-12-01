// Lifts one block on an address (0049, N-10, S-251), by its key through the owner-run
// function: the hard bounce's (an admin's "Send again" of an invitation that could not be
// delivered, for that one try) or the scope's league's complaint (the person accepted an
// invitation of the league by its link). Whether one was there.
import { sql } from 'kysely';
import type { EmailBlock } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { emailAddressKey } from '../db/email-address-key.ts';

export async function liftEmailBlock(
  scope: LeagueScope,
  address: string,
  why: EmailBlock,
): Promise<boolean> {
  const answer = await sql<{
    lifted: boolean;
  }>`select public.lift_email_block(${emailAddressKey(address)}, ${why}) as lifted`.execute(
    transactionOf(scope),
  );
  return answer.rows[0]?.lifted === true;
}
