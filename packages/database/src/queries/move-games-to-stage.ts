// Moves a season's games of the scope's league to the season's stage of a type, making
// the stage first when the season has none (step 2.302, S-298): the playoff stage is
// made the first time a round is marked "Playoffs". A decided game moved needs its
// correction in the same transaction (0009's games_result_change_needs_correction): the
// command writes it.
import type { StageType } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// The stage's own name, as insert-published-games.ts names the regular season's.
const stageNames: Readonly<Record<StageType, string>> = {
  regular: 'Regular season',
  playoff: 'Playoffs',
};

export async function moveGamesToStage(
  scope: LeagueScope,
  seasonId: string,
  gameIds: readonly string[],
  type: StageType,
): Promise<void> {
  if (gameIds.length === 0) return;
  const trx = transactionOf(scope);
  await sql`
    insert into stages (league_id, season_id, type, name)
    select ${scope.leagueId}, s.id, ${type}, ${stageNames[type]}
    from seasons s
    where s.league_id = ${scope.leagueId} and s.id = ${seasonId}
    on conflict (league_id, season_id) where type = ${sql.lit(type)} do nothing`.execute(trx);
  const stage = await trx
    .selectFrom('stages')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('type', '=', type)
    .executeTakeFirstOrThrow();
  await trx
    .updateTable('games')
    .set({ stage_id: stage.id })
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', 'in', [...gameIds])
    .execute();
}
