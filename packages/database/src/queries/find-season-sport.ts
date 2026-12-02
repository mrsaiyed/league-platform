// A season of the scope's league that is not in the bin, with its rules and its program's
// sport (step 2.291) in one read: the games store asks it on every tracker batch and most
// game commands, so it is one round trip. A program in the bin gives no sport.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type SeasonSportRow = {
  programId: string;
  rules: unknown;
  /** The program's sport key; undefined when the program is missing or in the bin. */
  sportKey: string | undefined;
};

export async function findSeasonSport(
  scope: LeagueScope,
  seasonId: string,
): Promise<SeasonSportRow | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .leftJoin('programs', (join) =>
      join
        .onRef('programs.league_id', '=', 'seasons.league_id')
        .onRef('programs.id', '=', 'seasons.program_id')
        .on('programs.deleted_at', 'is', null),
    )
    .select([
      'seasons.program_id as program_id',
      'seasons.rules as rules',
      'programs.sport_key as sport_key',
    ])
    .where('seasons.league_id', '=', scope.leagueId)
    .where('seasons.id', '=', seasonId)
    .where('seasons.deleted_at', 'is', null)
    .executeTakeFirst();
  if (row === undefined) return undefined;
  return {
    programId: row.program_id,
    rules: row.rules,
    sportKey: row.sport_key ?? undefined,
  };
}
