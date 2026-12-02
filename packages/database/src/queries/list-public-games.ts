// A season's published games for the public pages, in time order (those with no time
// last), all of them or one team's (P7 §4, U-5). Built field by field (T-29): teams
// by name and color, the venue's name and place, scores, status, a final game's overtime
// periods (0021) and its regulation periods, whether the old site recorded its day (S-216),
// and no person.
// A game in the bin, or one of a season still being set up, is not there; the tracker
// transfer alone asks for its league's own season whether shown or not (T-884).
import { sql } from 'kysely';
import { rulesOfGame, type PublicGame } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { listResultsBeingCorrected } from './list-results-being-corrected.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';

/** A public game and the round it belongs to, if any. */
export type PublicGameInRound = PublicGame & { readonly roundId: string | null };

export async function listPublicGames(
  scope: LeagueScope,
  seasonId: string,
  teamId?: string,
  /** `{ seasonShown: false }`: the season's games whether it is shown or not (T-884). */
  only: { readonly seasonShown: boolean } = { seasonShown: true },
): Promise<PublicGameInRound[]> {
  let query = transactionOf(scope)
    .selectFrom('games')
    .innerJoin('seasons', (join) =>
      join
        .onRef('seasons.league_id', '=', 'games.league_id')
        .onRef('seasons.id', '=', 'games.season_id'),
    )
    .innerJoin('leagues', 'leagues.id', 'games.league_id')
    // A game with no time yet takes its round's date as its day (step 2.159).
    .leftJoin('rounds', (join) =>
      join
        .onRef('rounds.league_id', '=', 'games.league_id')
        .onRef('rounds.id', '=', 'games.round_id'),
    )
    .innerJoin('teams as home', (join) =>
      join
        .onRef('home.league_id', '=', 'games.league_id')
        .onRef('home.id', '=', 'games.home_team_id'),
    )
    .innerJoin('teams as away', (join) =>
      join
        .onRef('away.league_id', '=', 'games.league_id')
        .onRef('away.id', '=', 'games.away_team_id'),
    )
    .leftJoin('divisions', (join) =>
      join
        .onRef('divisions.league_id', '=', 'games.league_id')
        .onRef('divisions.id', '=', 'games.division_id'),
    )
    .leftJoin('venues', (join) =>
      join
        .onRef('venues.league_id', '=', 'games.league_id')
        .onRef('venues.id', '=', 'games.venue_id'),
    )
    .leftJoin('courts', (join) =>
      join
        .onRef('courts.league_id', '=', 'games.league_id')
        .onRef('courts.id', '=', 'games.court_id'),
    )
    .select([
      'games.id as id',
      'games.round_id as round_id',
      'games.game_number as game_number',
      'games.starts_at as starts_at',
      sql<
        string | null
      >`coalesce(to_char(games.starts_at at time zone leagues.time_zone, 'YYYY-MM-DD'), to_char(rounds.date, 'YYYY-MM-DD'))`.as(
        'local_date',
      ),
      'games.status as status',
      'games.day_not_recorded as day_not_recorded',
      'games.home_score as home_score',
      'games.away_score as away_score',
      'games.overtime_periods as overtime_periods',
      // The rules it is played under, for its regulation periods only.
      'games.format as format',
      'seasons.rules as season_rules',
      'home.id as home_id',
      'home.slug as home_slug',
      'home.name as home_name',
      'home.color as home_color',
      sql<boolean>`home.deleted_at is not null`.as('home_removed'),
      'away.id as away_id',
      'away.slug as away_slug',
      'away.name as away_name',
      'away.color as away_color',
      sql<boolean>`away.deleted_at is not null`.as('away_removed'),
      'divisions.name as division_name',
      'venues.name as venue_name',
      'venues.address as venue_address',
      'venues.map_link as venue_map_link',
      'courts.name as court_name',
    ])
    .where('games.league_id', '=', scope.leagueId)
    .where('games.season_id', '=', seasonId)
    .where('games.deleted_at', 'is', null)
    .where('seasons.deleted_at', 'is', null);
  if (only.seasonShown) query = query.where('seasons.status', 'in', publicSeasonStatuses);
  if (teamId !== undefined) {
    query = query.where((eb) =>
      eb.or([eb('games.home_team_id', '=', teamId), eb('games.away_team_id', '=', teamId)]),
    );
  }
  // Bounded: one season's games, or one team's; the schedule page draws every one (an association's season is paged when it arrives, polish.md).
  const rows = await query
    .orderBy(sql`games.starts_at asc nulls last`)
    .orderBy(sql`games.game_number asc nulls last`)
    .orderBy('games.id')
    .execute();
  const stood = await listResultsBeingCorrected(
    scope,
    rows.filter((row) => row.status !== 'final' && row.status !== 'forfeit').map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    roundId: row.round_id,
    number: row.game_number,
    startsAt: row.starts_at === null ? null : row.starts_at.toISOString(),
    localDate: row.local_date,
    ...(row.day_not_recorded ? { dayNotRecorded: true as const } : {}),
    status: row.status,
    homeTeam: {
      id: row.home_id,
      slug: row.home_slug,
      name: row.home_name,
      color: row.home_color,
      removed: row.home_removed,
    },
    awayTeam: {
      id: row.away_id,
      slug: row.away_slug,
      name: row.away_name,
      color: row.away_color,
      removed: row.away_removed,
    },
    homeScore: row.home_score,
    awayScore: row.away_score,
    overtimePeriods: row.overtime_periods,
    periods: rulesOfGame(row.format, row.season_rules).gameFormat.periods === 2 ? 2 : 4,
    divisionName: row.division_name,
    venue:
      row.venue_name === null
        ? null
        : { name: row.venue_name, address: row.venue_address, mapLink: row.venue_map_link },
    courtName: row.court_name,
    ...(stood.has(row.id) ? { beingCorrected: stood.get(row.id) } : {}),
  }));
}
