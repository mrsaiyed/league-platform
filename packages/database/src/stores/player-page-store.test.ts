// The player's page against the real database, on the demo-shaped league (step 2.131): a
// tracked player's page matches their box score lines game by game, and their season on
// the statistics page; a player of a team whose statistics are its staff's only is "not
// found" to a visitor and shown to that team's coach. The two-league case is in
// ../isolation (public-reads-cases.test-helper.ts).
import { PGlite } from '@electric-sql/pglite';
import {
  defaultNamePolicy,
  publicViewer,
  readPlayerPage,
  readStatisticsTable,
  type Viewer,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { applyMigrations, pgliteDriver } from '../migrations/index.ts';
import { listPublicSeasons } from '../queries/index.ts';
import { demoLeague } from '../seed/demo-league-data.ts';
import { seedDemoLeagueInto } from '../seed/seed-demo-league.ts';
import { liveGamesStore } from './live-games-store.ts';
import { playerPageStore } from './player-page-store.ts';
import { standingsReadStore } from './standings-read-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let leagueId = '';
beforeAll(async () => {
  pglite = new PGlite();
  const run = await applyMigrations(pgliteDriver(pglite));
  if (!run.ok) throw new Error(run.error.message);
  await seedDemoLeagueInto(pglite);
  leagueId = (
    await pglite.query<{ id: string }>('select id from leagues where slug = $1', [demoLeague.slug])
  ).rows[0]!.id;
  db = createDatabase({ kind: 'pglite', pglite });
}, 180_000);
afterAll(async () => {
  await db?.close();
  await pglite?.close();
});

const read = <T>(work: (scope: LeagueScope) => Promise<T>) =>
  withTransaction(db, { leagueId }, work);
const viewing = (viewer: Viewer) => ({
  leagueId,
  viewer,
  audience: demoLeague.audience,
  policy: defaultNamePolicy,
});
const pageOf = (personId: string, viewer: Viewer = publicViewer(leagueId)) =>
  read((scope) =>
    readPlayerPage(playerPageStore(scope), {
      personId,
      pages: 'onByChoice',
      viewing: viewing(viewer),
    }),
  );
const teamId = async (slug: string) =>
  (
    await pglite.query<{ id: string }>('select id from teams where league_id = $1 and slug = $2', [
      leagueId,
      slug,
    ])
  ).rows[0]!.id;
/** A person with a line on the team in a final game they came on in. */
const playerOf = async (team: string) =>
  (
    await pglite.query<{ person_id: string }>(
      `select l.person_id from player_game_stats l
         join games g on g.league_id = l.league_id and g.id = l.game_id
        where l.league_id = $1 and l.team_id = $2 and g.status = 'final' and l.played
        order by l.person_id limit 1`,
      [leagueId, team],
    )
  ).rows[0]!.person_id;

describe("the player's page on the demo-shaped league (step 2.131)", () => {
  it("matches a tracked player's box score lines game by game, and the statistics page", async () => {
    const tracked = await teamId(demoLeague.trackedTeam);
    const personId = await playerOf(tracked);
    const page = await pageOf(personId);
    if (!page.ok) throw new Error(page.error.code);
    const [season] = page.value.seasons;
    expect(page.value.seasons).toHaveLength(1);
    expect(season!.teams.map((t) => t.teamId)).toEqual([tracked]);
    expect(page.value.name.text).not.toBeNull();
    // Every final game the player came on in, and no other.
    const finals = (
      await pglite.query<{ game_id: string }>(
        `select l.game_id from player_game_stats l
           join games g on g.league_id = l.league_id and g.id = l.game_id
          where l.league_id = $1 and l.person_id = $2 and g.status = 'final' and l.played
            and g.deleted_at is null`,
        [leagueId, personId],
      )
    ).rows.map((r) => r.game_id);
    expect(season!.games.map((g) => g.gameId).sort()).toEqual([...finals].sort());
    expect(finals.length).toBeGreaterThan(3);
    for (const game of season!.games) {
      const box = await read((scope) => liveGamesStore(scope).lines(game.gameId));
      const own = box.find((l) => l.personId === personId)!;
      expect(game.stats).toEqual(own.stats);
      expect(game.seconds).toBe(own.secondsPlayed);
      expect(game.teamId).toBe(own.teamId);
    }
    const table = await read((scope) =>
      readStatisticsTable(standingsReadStore(scope), {
        seasonId: season!.seasonId,
        viewing: viewing(publicViewer(leagueId)),
      }),
    );
    if (!table.ok) throw new Error(table.error.code);
    const row = table.value.players.find((p) => p.personId === personId)!;
    // The statistics page shows minutes as a statistic of its own (step 2.197); the player's
    // page keeps time as its seconds, so its statistics are the rest.
    const { minutes, ...rest } = row.stats;
    expect(minutes?.gamesRecorded).toBe(row.gamesPlayed);
    expect(season!.totals).toEqual({
      gamesPlayed: row.gamesPlayed,
      seconds: row.seconds,
      stats: rest,
    });
    expect(page.value.name).toEqual(row.name);
    expect(page.value.career).toMatchObject(season!.totals);
  });

  it("is not found to a visitor for a staff-only team's player, and shown to its coach", async () => {
    const [seasonId] = (await read((scope) => listPublicSeasons(scope))).map((s) => s.id);
    // A player on the roster of a team whose statistics are its staff's only.
    const { team: other, person: personId } = (
      await pglite.query<{ team: string; person: string }>(
        `select t.id as team, r.person_id as person from teams t
           join roster_entries r on r.league_id = t.league_id and r.team_id = t.id
          where t.league_id = $1 and t.season_id = $2 and t.stats_visibility = 'staff'
          order by t.id, r.person_id limit 1`,
        [leagueId, seasonId],
      )
    ).rows[0]!;
    expect(await pageOf(personId)).toEqual({ ok: false, error: { code: 'player-not-found' } });
    const coach = { leagueId, leagueAdmin: false, staffOfTeamIds: [other] };
    const shown = await pageOf(personId, coach);
    if (!shown.ok) throw new Error(shown.error.code);
    expect(shown.value.seasons[0]!.teams.map((t) => t.teamId)).toEqual([other]);
  });

  it('finds no one for an id that is not a database id', async () => {
    expect(await pageOf('not-an-id')).toEqual({ ok: false, error: { code: 'player-not-found' } });
  });
});
