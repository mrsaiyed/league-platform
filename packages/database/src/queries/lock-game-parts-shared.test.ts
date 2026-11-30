// lockGamePartsShared (T-780) holds a game's two teams, then its court, FOR SHARE, live ones
// of the scope's league only. The waiting itself is proven on the real PostgreSQL
// (tests/real-postgres); this proves the statements sent, their order and what they hold.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newCourt,
  newGame,
  newLeague,
  newSeason,
  newStage,
  newTeam,
  newVenue,
} from '../schema/schema.test-helper.ts';
import { lockGamePartsShared } from './lock-game-parts-shared.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let leagueId: string;
let otherLeagueId: string;
let home: string;
let away: string;
let court: string;
let gameId: string;
let noCourtGameId: string;
beforeAll(async () => {
  pglite = await freshSchema();
  const league = await newLeague(pglite);
  leagueId = league.leagueId;
  otherLeagueId = (await newLeague(pglite)).leagueId;
  const seasonId = await newSeason(pglite, leagueId, league.defaultProgramId);
  const stageId = await newStage(pglite, leagueId, seasonId);
  home = await newTeam(pglite, leagueId, seasonId);
  away = await newTeam(pglite, leagueId, seasonId);
  const venue = await newVenue(pglite, leagueId);
  court = await newCourt(pglite, leagueId, venue);
  const game = { leagueId, seasonId, stageId, homeTeamId: home, awayTeamId: away };
  gameId = await newGame(pglite, { ...game, columns: { venue_id: venue, court_id: court } });
  noCourtGameId = await newGame(pglite, game);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** The statements sent while `work` runs, but the transaction's own. */
async function sent(work: () => Promise<void>): Promise<[string, unknown[]][]> {
  const query = vi.spyOn(pglite, 'query');
  try {
    await work();
    return query.mock.calls
      .map(
        ([sql, parameters]) =>
          [sql.toLowerCase(), (parameters ?? []) as unknown[]] as [string, unknown[]],
      )
      .filter(([sql]) => sql.includes(' from "'));
  } finally {
    query.mockRestore();
  }
}

describe('lockGamePartsShared', () => {
  it("holds the game's teams, in id order, then its court, FOR SHARE", async () => {
    const calls = await sent(() =>
      withTransaction(db, { leagueId }, (scope) => lockGamePartsShared(scope, gameId)),
    );
    const locks = calls.filter(([sql]) => sql.endsWith('for share'));
    expect(locks.map(([sql]) => sql.match(/from "(\w+)"/)?.[1])).toEqual(['teams', 'courts']);
    expect(locks[0]?.[0]).toMatch(
      /^select "id" from "teams" where "league_id" = \$1 and "id" in \(\$2, \$3\) and "deleted_at" is null order by "id" for share$/,
    );
    expect(locks[0]?.[1]).toEqual([leagueId, home, away]);
    expect(locks[1]?.[1]).toEqual([leagueId, court]);
    const read = calls.find(([sql]) => sql.includes('from "games"'));
    expect(read?.[0]).toMatch(/"league_id" = \$1 and "id" = \$2/);
    expect(read?.[1]).toEqual([leagueId, gameId]);
  });
  it('holds no court for a game without one', async () => {
    const calls = await sent(() =>
      withTransaction(db, { leagueId }, (scope) => lockGamePartsShared(scope, noCourtGameId)),
    );
    expect(calls.filter(([sql]) => sql.includes('from "courts"'))).toHaveLength(0);
    expect(calls.filter(([sql]) => sql.includes('from "teams"'))).toHaveLength(1);
  });
  it("holds nothing for another league's game", async () => {
    const calls = await sent(() =>
      withTransaction(db, { leagueId: otherLeagueId }, (scope) =>
        lockGamePartsShared(scope, gameId),
      ),
    );
    expect(calls.filter(([sql]) => sql.endsWith('for share'))).toHaveLength(0);
  });
});
