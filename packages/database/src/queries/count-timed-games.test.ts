// countTimedGames (step 2.328): the games of the scope's league with a time entered, the
// ones a new zone moves the shown hour of; not a game with no time, a game in the bin, a
// game of a season in the bin, or another league's game.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newSeason,
  newStage,
  newTeam,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { countTimedGames } from './count-timed-games.ts';

let pglite: PGlite;
let db: DatabaseHandle;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const count = (league: MadeLeague) =>
  withTransaction(db, { leagueId: league.leagueId, accountId: league.ownerId }, (scope) =>
    countTimedGames(scope),
  );

/** A season of `league` with two teams and a stage; adds games with the given columns. */
async function seasonWithGames(league: MadeLeague, games: Record<string, unknown>[]) {
  const seasonId = await newSeason(pglite, league.leagueId, league.defaultProgramId);
  const stageId = await newStage(pglite, league.leagueId, seasonId);
  const homeTeamId = await newTeam(pglite, league.leagueId, seasonId);
  const awayTeamId = await newTeam(pglite, league.leagueId, seasonId);
  for (const columns of games) {
    await newGame(pglite, {
      leagueId: league.leagueId,
      seasonId,
      stageId,
      homeTeamId,
      awayTeamId,
      columns,
    });
  }
  return seasonId;
}

describe('countTimedGames', () => {
  it('counts the league’s games with a time, and nothing else', async () => {
    const league = await newLeague(pglite);
    const elsewhere = await newLeague(pglite);
    expect(await count(league)).toBe(0);
    await seasonWithGames(league, [
      { starts_at: '2026-11-22T18:00:00Z' },
      { starts_at: '2026-11-29T18:00:00Z' },
      { starts_at: null },
      { starts_at: '2026-12-06T18:00:00Z', deleted_at: '2026-12-01T00:00:00Z' },
    ]);
    const binned = await seasonWithGames(league, [{ starts_at: '2026-10-01T18:00:00Z' }]);
    await pglite.query('update seasons set deleted_at = now() where id = $1', [binned]);
    await seasonWithGames(elsewhere, [{ starts_at: '2026-11-22T18:00:00Z' }]);
    expect(await count(league)).toBe(2);
    expect(await count(elsewhere)).toBe(1);
  });
});
