// Keeps the answer to a form post under the claim it was answered under (step 2.251,
// T-986), for `keepSeconds` by the database's clock. A claim no longer there (it ran past
// its time and another copy answered) keeps nothing.
import { sql } from 'kysely';
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function finishFormAnswer(
  scope: LeagueScope,
  digest: string,
  claim: string,
  body: JsonObject,
  keepSeconds: number,
): Promise<void> {
  await transactionOf(scope)
    .updateTable('form_answers')
    .set({ body, expires_at: sql<Date>`now() + make_interval(secs => ${keepSeconds})` })
    .where('league_id', '=', scope.leagueId)
    .where('kind', '=', 'request')
    .where('holder', '=', digest)
    .where('claim', '=', claim)
    .execute();
}
