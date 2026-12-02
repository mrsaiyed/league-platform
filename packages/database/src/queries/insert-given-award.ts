// Gives an award by hand (step 2.305), in the scope's league: an id of the database's own
// (no source key), last in its week's or season's order. The command has checked that the
// season, round, team and person are the season's own; the foreign keys hold the league.
import type { AwardWinner } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertGivenAward(
  scope: LeagueScope,
  award: AwardWinner & { readonly seasonId: string; readonly awardTypeId: string },
): Promise<string> {
  const trx = transactionOf(scope);
  let others = trx
    .selectFrom('awards')
    .select((eb) => eb.fn.countAll<string>().as('given'))
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', award.seasonId)
    .where('award_type_id', '=', award.awardTypeId)
    .where('removed_at', 'is', null);
  others =
    award.roundId === null
      ? others.where('round_id', 'is', null)
      : others.where('round_id', '=', award.roundId);
  const given = Number((await others.executeTakeFirst())?.given ?? 0);
  const row = await trx
    .insertInto('awards')
    .values({
      league_id: scope.leagueId,
      season_id: award.seasonId,
      award_type_id: award.awardTypeId,
      round_id: award.roundId,
      person_id: award.personId,
      team_id: award.teamId,
      sort_order: Math.min(1000, given),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
