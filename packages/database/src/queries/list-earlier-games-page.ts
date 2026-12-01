// A page of the scope's earlier games (step 2.264, S-221; step 2.156 read them a round at
// a time), as list-earlier-rounds.ts counts them: the games that started before the
// league's today and are final, forfeited, postponed or cancelled; in no bin, of a season
// in no bin; of those, the ones in the person's reach (before the cut); of the round named,
// if one is (a season's games in no round, for a season's key); older than the game named
// by `before` (by start, then id), if one is, read in this league only, so an id of no game
// here gives no rows; newest first, then by id, the higher first; at most `limit`. Each
// with its season's program, its day in the league's time zone and whether the account is
// assigned to it. Every table read is filtered to the scope's league (T-28).
import { sql } from 'kysely';
import type { EarlierGamesFilter, GamesWindow, ScoringReach } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { gameInList, gamesForLists, inReachOf, leagueDayOf } from './games-for-lists.ts';
import { overOrCalledOff } from './list-earlier-rounds.ts';

export async function listEarlierGamesPage(
  scope: LeagueScope,
  accountId: string,
  reach: ScoringReach,
  filter: EarlierGamesFilter,
  limit: number,
): Promise<GamesWindow> {
  const league = await leagueDayOf(scope);
  if (league === undefined) return { today: '', liveFrom: '', games: [] };
  let games = gamesForLists(scope, accountId, league)
    .where('g.starts_at', '<', league.from_at)
    .where('g.status', 'in', overOrCalledOff)
    .where(inReachOf(scope, accountId, reach));
  const round = filter.round;
  if (round !== undefined) {
    games =
      'roundId' in round
        ? games.where('g.round_id', '=', round.roundId)
        : games.where('g.round_id', 'is', null).where('g.season_id', '=', round.seasonId);
  }
  if (filter.before !== undefined) {
    games = games.where(
      sql<boolean>`(g.starts_at, g.id) < (
        select b.starts_at, b.id from games b
        where b.league_id = ${scope.leagueId} and b.id = ${filter.before}
      )`,
    );
  }
  const rows = await games
    .orderBy('g.starts_at', 'desc')
    .orderBy('g.id', 'desc')
    .limit(limit)
    .execute();
  return { today: league.today, liveFrom: league.live_from, games: rows.map(gameInList) };
}
