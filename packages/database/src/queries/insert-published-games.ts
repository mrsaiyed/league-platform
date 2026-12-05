// Creates the games a publication adds, in the scope's league (P7 §4.4). The season's
// regular stage is made if it has none yet. A game's division is its teams' when both are
// in the same one, else empty (a game across divisions); its time is read in the league's
// own time zone and its court found by name at its venue. Everything the database checks
// (teams of the season, court at the venue) still holds, so a wrong id raises. A game whose
// id a game already has, in any league, is not made (games ids are one set for every
// league): the count made says so, and the command refuses in words rather than raising.
// Each gets the season's next game number, after the highest any of its games holds or held
// (one in the bin included, so a number is never given twice), in the order given: the plan
// orders them by date and time (step 2.53, S-90). A game added to a round whose games are
// in the playoff stage is put there too (step 2.302, S-298).
import type { NewPublishedGame } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertPublishedGames(
  scope: LeagueScope,
  seasonId: string,
  games: readonly NewPublishedGame[],
): Promise<number> {
  if (games.length === 0) return 0;
  const trx = transactionOf(scope);
  const league = await trx
    .selectFrom('leagues')
    .select('time_zone')
    .where('id', '=', scope.leagueId)
    .executeTakeFirst();
  const zone = league?.time_zone ?? 'UTC';
  await sql`
    insert into stages (league_id, season_id, name)
    select ${scope.leagueId}, s.id, 'Regular season'
    from seasons s
    where s.league_id = ${scope.leagueId} and s.id = ${seasonId}
    on conflict (league_id, season_id) where type = 'regular' do nothing`.execute(trx);
  const stage = await trx
    .selectFrom('stages')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('type', '=', 'regular')
    .executeTakeFirstOrThrow();
  const rows = games.map((g, i) => ({
    n: i + 1,
    id: g.id,
    round_id: g.roundId,
    home_team_id: g.homeTeamId,
    away_team_id: g.awayTeamId,
    day: g.date,
    clock: g.time,
    venue_id: g.venueId,
    court: g.court,
    capture_mode: g.captureMode,
  }));
  const made = await sql<{ id: string }>`
    insert into games (id, league_id, season_id, stage_id, division_id, round_id,
      home_team_id, away_team_id, starts_at, venue_id, court_id, status, capture_mode,
      game_number)
    select g.id, ${scope.leagueId}, ${seasonId},
      -- A game added to a round marked "Playoffs" joins its round there (step 2.302).
      coalesce(
        (select p.stage_id from games p
           join stages ps on ps.league_id = p.league_id and ps.id = p.stage_id
          where p.league_id = ${scope.leagueId} and p.season_id = ${seasonId}
            and p.round_id = g.round_id and ps.type = 'playoff'
          limit 1),
        ${stage.id}),
      (select case when h.division_id = a.division_id then h.division_id end
         from teams h, teams a
        where h.league_id = ${scope.leagueId} and h.id = g.home_team_id
          and a.league_id = ${scope.leagueId} and a.id = g.away_team_id),
      g.round_id, g.home_team_id, g.away_team_id,
      (g.day::date + g.clock::time) at time zone ${zone},
      g.venue_id,
      (select c.id from courts c
        where c.league_id = ${scope.leagueId} and c.venue_id = g.venue_id
          and c.name = g.court and c.deleted_at is null),
      'scheduled', g.capture_mode,
      case when top.n + g.n <= 100000 then top.n + g.n end
    from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
      as g(n integer, id uuid, round_id uuid, home_team_id uuid, away_team_id uuid, day text,
           clock text, venue_id uuid, court text, capture_mode text),
      (select coalesce(max(x.game_number), 0) as n from games x
        where x.league_id = ${scope.leagueId} and x.season_id = ${seasonId}) as top
    on conflict (id) do nothing
    returning id`.execute(trx);
  return made.rows.length;
}
