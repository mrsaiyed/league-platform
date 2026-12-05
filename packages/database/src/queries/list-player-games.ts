// One person's box score lines in the league's decided games (final or forfeit, not in the
// bin), with each game's teams, date and score: what the player's page reads (step 2.131).
// Every table is filtered to the league (T-28), not only the lines, and a season in the bin
// is left out. A game of the playoff stage is marked `playoff` (step 2.303, S-298). Which seasons and teams a viewer may see is core's (readPlayerPage). Built
// field by field (T-29): no contact field, birth date or account id is read.
import type { PlayerGameRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { statCounts } from './list-decided-game-lines.ts';
import { decidedGameStatuses } from '../db/shown-statuses.ts';

export async function listPlayerGames(
  scope: LeagueScope,
  personId: string,
): Promise<PlayerGameRecord[]> {
  // Bounded: one person's box score lines, a game each.
  const rows = await transactionOf(scope)
    .selectFrom('player_game_stats as l')
    .innerJoin('games as g', (join) =>
      join.onRef('g.league_id', '=', 'l.league_id').onRef('g.id', '=', 'l.game_id'),
    )
    .innerJoin('seasons as s', (join) =>
      join.onRef('s.league_id', '=', 'g.league_id').onRef('s.id', '=', 'g.season_id'),
    )
    .innerJoin('stages as st', (join) =>
      join
        .onRef('st.league_id', '=', 'g.league_id')
        .onRef('st.season_id', '=', 'g.season_id')
        .onRef('st.id', '=', 'g.stage_id'),
    )
    .select([
      'st.type as stage_type',
      'g.id as game_id',
      'g.season_id',
      'g.status',
      'g.capture_mode',
      'g.starts_at',
      'g.day_not_recorded',
      'g.home_team_id',
      'g.away_team_id',
      'g.home_score',
      'g.away_score',
      'l.team_id',
      'l.played',
      'l.seconds_played',
      'l.stats',
    ])
    .where('l.league_id', '=', scope.leagueId)
    .where('g.league_id', '=', scope.leagueId)
    .where('s.league_id', '=', scope.leagueId)
    .where('l.person_id', '=', personId)
    .where('g.status', 'in', decidedGameStatuses)
    .where('g.deleted_at', 'is', null)
    .where('s.deleted_at', 'is', null)
    .orderBy('g.starts_at')
    .orderBy('g.id')
    .orderBy('l.team_id')
    .execute();
  return rows.map((row) => ({
    gameId: row.game_id,
    seasonId: row.season_id,
    status: row.status,
    captureMode: row.capture_mode,
    startsAt: row.starts_at === null ? null : row.starts_at.toISOString(),
    ...(row.day_not_recorded ? { dayNotRecorded: true as const } : {}),
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    homeScore: row.home_score,
    awayScore: row.away_score,
    teamId: row.team_id,
    played: row.played,
    secondsPlayed: row.seconds_played,
    stats: statCounts(row.stats),
    ...(row.stage_type === 'playoff' ? { playoff: true as const } : {}),
  }));
}
