// Changes a game of the scope's league that a publication moves or re-records (P7 §4.4).
// A game that is live or decided is never changed here: false then, as for a game that is
// not in the season or is in the bin. A time is read in the league's own time zone and a
// court is found by name at its venue. A postponed game given a new slot is scheduled again
// (T-326): only a postponed one, so a cancelled game moved in a draft stays called off.
// A game given a new round takes that round's stage (step 2.302).
import type { PublishedGameChange } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updatePublishedGame(
  scope: LeagueScope,
  seasonId: string,
  gameId: string,
  change: PublishedGameChange,
): Promise<boolean> {
  // A change that names nothing would build an empty update: nothing is changed.
  if (change.slot === undefined && change.captureMode === undefined) return false;
  const trx = transactionOf(scope);
  const league = await trx
    .selectFrom('leagues')
    .select('time_zone')
    .where('id', '=', scope.leagueId)
    .executeTakeFirst();
  const zone = league?.time_zone ?? 'UTC';
  const slot = change.slot;
  const row = await trx
    .updateTable('games')
    .set({
      ...(change.captureMode === undefined ? {} : { capture_mode: change.captureMode }),
      ...(change.status === undefined
        ? {}
        : {
            status: sql<string>`case when status = 'postponed' then ${change.status} else status end`,
          }),
      ...(slot === undefined
        ? {}
        : {
            round_id: slot.roundId,
            // The stage follows the round (step 2.302, S-298): a game moved into a round
            // marked "Playoffs" joins its playoff stage; any other round is the regular season.
            stage_id: sql<string>`coalesce(
              (select p.stage_id from games p
                 join stages ps on ps.league_id = p.league_id and ps.id = p.stage_id
                where p.league_id = ${scope.leagueId} and p.season_id = ${seasonId}
                  and p.round_id = ${slot.roundId} and ps.type = 'playoff'
                limit 1),
              (select rs.id from stages rs
                where rs.league_id = ${scope.leagueId} and rs.season_id = ${seasonId}
                  and rs.type = 'regular'),
              stage_id)`,
            venue_id: slot.venueId,
            court_id: sql<string | null>`(
              select c.id from courts c
              where c.league_id = ${scope.leagueId} and c.venue_id = ${slot.venueId}
                and c.name = ${slot.court} and c.deleted_at is null)`,
            starts_at: sql<Date>`(${slot.date}::date + ${slot.time}::time) at time zone ${zone}`,
            // A day the admin gives is a day recorded (S-216).
            day_not_recorded: false,
          }),
    })
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', '=', gameId)
    .where('deleted_at', 'is', null)
    .where('status', 'not in', ['live', 'final', 'forfeit'])
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
