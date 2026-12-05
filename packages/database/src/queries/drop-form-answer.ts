// Removes one claim on a form post's answer (step 2.251, T-986): a post that failed outright
// (it is not an answer: the next try runs), or a kept answer that no longer holds. Only
// that claim goes; a newer one under the same post stays.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function dropFormAnswer(
  scope: LeagueScope,
  digest: string,
  claim: string,
): Promise<void> {
  await transactionOf(scope)
    .deleteFrom('form_answers')
    .where('league_id', '=', scope.leagueId)
    .where('kind', '=', 'request')
    .where('holder', '=', digest)
    .where('claim', '=', claim)
    .execute();
}
