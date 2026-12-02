// The words the games area and the tracker show beside the games a page shows (step 2.93 part 6,
// apps/web's games.namesOf): the teams of those games by id, name and color, in the bin or
// not (and whether it is), so an old game keeps its teams' names; the seasons of those games
// by id and name, so an earlier round of another season is named with its season (step
// 2.156); and who is assigned to score each of them, as account ids. Only the rows of the
// games named are read (step 2.216, T-908): a league with years of games reads a page's
// worth, not every season it ever had. An account's name is not read here: the fence lets an
// account read only its own accounts row, so the caller names them through
// listAccessNames. Who may read this is the games commands' check, made by the page
// before it asks. Built field by field (T-29).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type GameNamesRows = {
  /** `removed`: in the bin (step 2.56: the list names it "(removed)"). */
  readonly teams: readonly {
    readonly id: string;
    readonly name: string;
    readonly removed: boolean;
    /** The team's own color, #rrggbb, for its shield (step 2.129 part 2); null: none. */
    readonly color: string | null;
  }[];
  readonly seasons: readonly { readonly id: string; readonly name: string }[];
  readonly assignments: readonly { readonly gameId: string; readonly accountId: string }[];
};

/** Teams and seasons a page names beside its games: a picker's teams, a round's season. */
export type AlsoNamedIds = {
  readonly teamIds?: readonly string[];
  readonly seasonIds?: readonly string[];
};

export async function listGameNames(
  scope: LeagueScope,
  gameIds: readonly string[],
  also: AlsoNamedIds = {},
): Promise<GameNamesRows> {
  const teamIds = [...new Set(also.teamIds ?? [])];
  const seasonIds = [...new Set(also.seasonIds ?? [])];
  if (gameIds.length === 0 && teamIds.length === 0 && seasonIds.length === 0) {
    return { teams: [], seasons: [], assignments: [] };
  }
  const tx = transactionOf(scope);
  // The games named, by id alone: each read below keeps to the scope's league by its own
  // filter, so another league's game id among them names nothing (T-28).
  // An empty list is never sent: `in ()` is not SQL, so an id no row has stands in.
  const none = ['00000000-0000-0000-0000-000000000000'];
  const listed = (ids: readonly string[]) => (ids.length === 0 ? none : [...ids]);
  const shown = () => tx.selectFrom('games').where('id', 'in', listed(gameIds));
  // Bounded: the two teams of each game named and the teams named beside them (a picker's),
  // and gameIds is the games one page shows.
  const teams = await tx
    .selectFrom('teams')
    .select(['id', 'name', 'deleted_at', 'color'])
    .where('league_id', '=', scope.leagueId)
    .where((eb) =>
      eb.or([
        eb('id', 'in', shown().select('home_team_id')),
        eb('id', 'in', shown().select('away_team_id')),
        eb('id', 'in', listed(teamIds)),
      ]),
    )
    .orderBy('id')
    .execute();
  // Bounded: the seasons of the games named, at most one each, and those named beside them.
  const seasons = await tx
    .selectFrom('seasons')
    .select(['id', 'name'])
    .where('league_id', '=', scope.leagueId)
    .where((eb) =>
      eb.or([eb('id', 'in', shown().select('season_id')), eb('id', 'in', listed(seasonIds))]),
    )
    .orderBy('id')
    .execute();
  // Bounded: the scorekeepers of the games named, a few each.
  const assignments = await tx
    .selectFrom('game_assignments')
    .select(['game_id', 'account_id'])
    .where('league_id', '=', scope.leagueId)
    .where('game_id', 'in', listed(gameIds))
    // In the order they were made, so a game's scorekeepers are listed as they were added.
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  return {
    teams: teams.map((row) => ({
      id: row.id,
      name: row.name,
      removed: row.deleted_at !== null,
      color: row.color,
    })),
    seasons: seasons.map((row) => ({ id: row.id, name: row.name })),
    assignments: assignments.map((row) => ({ gameId: row.game_id, accountId: row.account_id })),
  };
}
