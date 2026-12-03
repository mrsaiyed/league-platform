// The final games of a season, not in the bin, whose one side the tracker's transfer kept
// as a team (step 2.233, T-770, T-771): that side's team, its final score, the game's saved
// state, and who has a line of that team in the game. The side's stand-ins have no line,
// so core reads their part of the team's season totals from the state by the engine
// (unlinedCounts), as a game's page does: no count is kept twice.
import { sql } from 'kysely';
import type { PlayedStage, SideAsTeamGameRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { stageFilter } from './stage-filter.ts';

export async function listSideAsTeamGames(
  scope: LeagueScope,
  seasonId: string,
  stage?: PlayedStage,
): Promise<SideAsTeamGameRecord[]> {
  // Bounded: one row a team of a game of one season.
  const result = await sql<{
    game_id: string;
    team_id: string;
    side: 'home' | 'away';
    state: unknown;
    score: number | null;
    lined_ids: string[];
    counted: boolean;
  }>`
    select g.id as game_id, t.team_id, s.side_as_team as side, s.state, t.score,
           coalesce((select array_agg(lower(l.person_id::text) order by l.person_id)
                       from player_game_stats l
                      where l.league_id = g.league_id and l.game_id = g.id
                        and l.team_id = t.team_id), '{}') as lined_ids,
           exists (select 1 from player_game_stats l
                    where l.league_id = g.league_id and l.game_id = g.id
                      and l.team_id = t.team_id and l.played) as counted
      from games g
      join game_states s on s.league_id = g.league_id and s.game_id = g.id
      cross join lateral (
        select case s.side_as_team when 'home' then g.home_team_id else g.away_team_id end
                 as team_id,
               case s.side_as_team when 'home' then g.home_score else g.away_score end
                 as score
      ) t
     where g.league_id = ${scope.leagueId} and g.season_id = ${seasonId} ${stageFilter(stage)}
       and g.status = 'final' and g.deleted_at is null
       and s.side_as_team in ('home', 'away')
     order by g.id`.execute(transactionOf(scope));
  return result.rows.map((row) => ({
    gameId: row.game_id,
    teamId: row.team_id,
    side: row.side,
    state: row.state,
    score: row.score,
    linedIds: row.lined_ids,
    countedByLines: row.counted,
  }));
}
