// Changes an award's round and winner at the version read (step 2.305), in the scope's
// league: the kept note goes, as the winner is now named. Its new version, or undefined
// when it changed since or was removed.
import type { AwardWinner } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateAwardWinner(
  scope: LeagueScope,
  awardId: string,
  winner: AwardWinner,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('awards')
    .set({
      round_id: winner.roundId,
      person_id: winner.personId,
      team_id: winner.teamId,
      note: null,
    })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', awardId)
    .where('version', '=', version)
    .where('removed_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
