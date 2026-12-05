// Leaves a one-time notice for one person in the scope's league, in place of any before it
// (step 2.251, T-986): kept `keepSeconds` by the database's own clock. The league's notices
// and answers already past their time go first.
import type { JsonObject } from '../db/schema-types.ts';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { sweepFormAnswers } from './sweep-form-answers.ts';

export async function leaveFormNotice(
  scope: LeagueScope,
  holder: string,
  body: JsonObject,
  keepSeconds: number,
): Promise<void> {
  await sweepFormAnswers(scope);
  await transactionOf(scope)
    .insertInto('form_answers')
    .values({
      league_id: scope.leagueId,
      kind: 'notice',
      holder,
      body,
      expires_at: sql<Date>`now() + make_interval(secs => ${keepSeconds})`,
    })
    .onConflict((conflict) =>
      conflict.columns(['league_id', 'kind', 'holder']).doUpdateSet({
        body,
        claim: sql<string>`gen_random_uuid()`,
        expires_at: sql<Date>`now() + make_interval(secs => ${keepSeconds})`,
      }),
    )
    .execute();
}
