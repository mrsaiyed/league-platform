// Claims the answer to one form post in the scope's league (step 2.251, T-986), or reads
// the claim another copy holds. `mine`: no live row was there and this one is now, with
// its own claim, kept `claimSeconds` while it is answered. `running`: another post of it
// is being answered. `kept`: its answer, with the claim it was given under.
import { sql } from 'kysely';
import type { JsonValue } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { sweepFormAnswers } from './sweep-form-answers.ts';

export type FormAnswerClaim =
  | { readonly kind: 'mine'; readonly claim: string }
  | { readonly kind: 'running' }
  | { readonly kind: 'kept'; readonly claim: string; readonly body: JsonValue };

export async function claimFormAnswer(
  scope: LeagueScope,
  digest: string,
  claimSeconds: number,
): Promise<FormAnswerClaim> {
  await sweepFormAnswers(scope);
  const tx = transactionOf(scope);
  const made = await tx
    .insertInto('form_answers')
    .values({
      league_id: scope.leagueId,
      kind: 'request',
      holder: digest,
      expires_at: sql<Date>`now() + make_interval(secs => ${claimSeconds})`,
    })
    .onConflict((conflict) => conflict.columns(['league_id', 'kind', 'holder']).doNothing())
    .returning('claim')
    .executeTakeFirst();
  if (made !== undefined) return { kind: 'mine', claim: made.claim };
  const found = await tx
    .selectFrom('form_answers')
    .select(['claim', 'body'])
    .where('league_id', '=', scope.leagueId)
    .where('kind', '=', 'request')
    .where('holder', '=', digest)
    .executeTakeFirst();
  // Removed between the two statements by another copy: as if being answered; asked again.
  if (found === undefined || found.body === null) return { kind: 'running' };
  return { kind: 'kept', claim: found.claim, body: found.body };
}
