// The rounds of a season's published schedule that hold games, in the scope's league, each
// with whether its games are in the season's playoff stage and how many of them are
// decided (final or a forfeit): what Admin → Schedule's "Playoffs" switch draws (step
// 2.302, S-298). A round with no game yet is not listed: nothing could be moved.
import { decidedGameStatuses } from '../db/shown-statuses.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type PlayoffRoundRow = {
  readonly roundId: string;
  /** Every game of the round is in the playoff stage. */
  readonly playoff: boolean;
  readonly decided: number;
};

export async function listPlayoffRounds(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly PlayoffRoundRow[]> {
  const trx = transactionOf(scope);
  // Bounded: one season's games, grouped by round.
  const rows = await trx
    .selectFrom('games')
    .innerJoin('stages', (join) =>
      join
        .onRef('stages.league_id', '=', 'games.league_id')
        .onRef('stages.season_id', '=', 'games.season_id')
        .onRef('stages.id', '=', 'games.stage_id'),
    )
    .select((eb) => [
      'games.round_id',
      eb.fn.count<string>('games.id').filterWhere('stages.type', '=', 'playoff').as('in_playoffs'),
      eb.fn.count<string>('games.id').as('games'),
      eb.fn
        .count<string>('games.id')
        .filterWhere('games.status', 'in', decidedGameStatuses)
        .as('decided'),
    ])
    .where('games.league_id', '=', scope.leagueId)
    .where('games.season_id', '=', seasonId)
    .where('games.round_id', 'is not', null)
    .groupBy('games.round_id')
    .orderBy('games.round_id')
    .execute();
  return rows.flatMap((row) =>
    row.round_id === null
      ? []
      : [
          {
            roundId: row.round_id,
            playoff: Number(row.in_playoffs) === Number(row.games),
            decided: Number(row.decided),
          },
        ],
  );
}
