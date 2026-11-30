// lockGamePartsShared (T-780) holds a game's two teams, then its court, FOR SHARE OF those rows only, live ones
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
  newDivision,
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
let division: string;
let venue: string;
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
  division = await newDivision(pglite, leagueId, seasonId);
  venue = await newVenue(pglite, leagueId);
  court = await newCourt(pglite, leagueId, venue);
  const game = { leagueId, seasonId, stageId, homeTeamId: home, awayTeamId: away };
  gameId = await newGame(pglite, {
    ...game,
    columns: { division_id: division, venue_id: venue, court_id: court },
  });
  noCourtGameId = await newGame(pglite, game);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** The statements sent while `work` runs, but the transaction's own. */
async function sent(work: () => Promise<unknown>): Promise<[string, unknown[]][]> {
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
  // Each statement holds only its own table's rows (`of`), never the game's row.
  it("holds the game's division, its teams in id order, its venue, then its court, FOR SHARE", async () => {
    let held: readonly string[] = [];
    const calls = await sent(async () => {
      held = await withTransaction(db, { leagueId }, (scope) => lockGamePartsShared(scope, gameId));
    });
    expect(held).toEqual([division, ...[home, away].sort(), venue, court]);
    const locks = calls.filter(([sql]) => sql.includes(' for share of '));
    expect(locks.map(([sql]) => sql.match(/for share of "(\w+)"$/)?.[1])).toEqual([
      'd',
      't',
      'v',
      'c',
    ]);
    const tables = ['divisions', 'teams', 'venues', 'courts'];
    tables.forEach((table, at) => {
      const as = table[0] ?? '';
      expect(locks[at]?.[0]).toMatch(
        new RegExp(`^select "${as}"\\."id" from "${table}" as "${as}" inner join "games" as "g"`),
      );
      expect(locks[at]?.[0]).toMatch(
        new RegExp(
          `where "${as}"\\."league_id" = \\$1 and "g"\\."id" = \\$2 .*"${as}"\\."deleted_at" is null .*for share of "${as}"$`,
        ),
      );
      expect(locks[at]?.[1]).toEqual([leagueId, gameId]);
    });
    expect(locks[1]?.[0]).toMatch(/order by "t"\."id" for share of "t"$/);
  });
  it('holds no division, venue or court for a game without them', async () => {
    const calls = await sent(() =>
      withTransaction(db, { leagueId }, (scope) => lockGamePartsShared(scope, noCourtGameId)),
    );
    let held: readonly string[] = [];
    await withTransaction(db, { leagueId }, async (scope) => {
      held = await lockGamePartsShared(scope, noCourtGameId);
    });
    expect(held).toEqual([home, away].sort());
    expect(calls.length).toBeGreaterThan(0);
  });
  it("holds nothing for another league's game", async () => {
    const calls = await sent(() =>
      withTransaction(db, { leagueId: otherLeagueId }, (scope) =>
        lockGamePartsShared(scope, gameId),
      ),
    );
    expect(calls.length).toBeGreaterThan(0);
    const held = await withTransaction(db, { leagueId: otherLeagueId }, (scope) =>
      lockGamePartsShared(scope, gameId),
    );
    expect(held).toEqual([]);
  });
});
