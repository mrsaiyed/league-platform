// The public schedule's bracket (step 2.304 part b): filled as the admin's is, with each
// named team's name, only for a season the public may see, and only the scope's league's,
// with another league's bracket beside it.
import type { PGlite } from '@electric-sql/pglite';
import type { PlacedSlot } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newSeason,
  newStage,
  newTeam,
  unique,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { listPublicBracket } from './list-public-bracket.ts';
import { replaceBracketSlots } from './replace-bracket-slots.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let league: MadeLeague;
let other: MadeLeague;
let seasonId: string;
let draftSeasonId: string;
let emptySeasonId: string;
let otherSeasonId: string;
const team: Record<string, string> = {};

const inLeague = <T>(leagueId: string, work: (scope: LeagueScope) => Promise<T>) =>
  withTransaction(db, { leagueId }, work);

const four = (semi1: string | null): PlacedSlot[] => [
  {
    round: 1,
    position: 1,
    home: { kind: 'seed', seed: 1 },
    away: { kind: 'seed', seed: 4 },
    gameId: semi1,
  },
  {
    round: 1,
    position: 2,
    home: { kind: 'seed', seed: 2 },
    away: { kind: 'seed', seed: 3 },
    gameId: null,
  },
  {
    round: 2,
    position: 1,
    home: { kind: 'winner', round: 1, position: 1 },
    away: { kind: 'winner', round: 1, position: 2 },
    gameId: null,
  },
];

/** A public season with four teams seeded 1 to 4 and semifinal 1 played (40-31). */
async function seasonWithBracket(made: MadeLeague, names: readonly string[], slug: string) {
  const L = made.leagueId;
  const id = await newSeason(pglite, L, made.defaultProgramId, { slug, isCurrent: true });
  await pglite.query("update seasons set status = 'active' where id = $1", [id]);
  const stage = await newStage(pglite, L, id);
  const ids: string[] = [];
  for (const [i, name] of names.entries()) {
    const t = await newTeam(pglite, L, id, { slug: unique('t'), name });
    team[name] = t;
    ids.push(t);
    await pglite.query(
      `insert into standings_rows (league_id, season_id, team_id, seed, rank)
       values ($1, $2, $3, $4, $4)`,
      [L, id, t, i + 1],
    );
  }
  const semi1 = await newGame(pglite, {
    leagueId: L,
    seasonId: id,
    stageId: stage,
    homeTeamId: ids[0] ?? '',
    awayTeamId: ids[3] ?? '',
    columns: {
      status: 'final',
      home_score: 40,
      away_score: 31,
      finalized_at: new Date('2026-11-01T20:00:00Z'),
    },
  });
  await inLeague(L, (scope) => replaceBracketSlots(scope, id, four(semi1)));
  return id;
}

beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  league = await newLeague(pglite, unique('pub'));
  other = await newLeague(pglite, unique('pub'));
  seasonId = await seasonWithBracket(league, ['Hawks', 'Owls', 'Bears', 'Wolves'], 'fall');
  otherSeasonId = await seasonWithBracket(other, ['Elsewhere 1', 'E2', 'E3', 'E4'], 'fall');
  draftSeasonId = await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'draft',
  });
  await inLeague(league.leagueId, (scope) => replaceBracketSlots(scope, draftSeasonId, four(null)));
  emptySeasonId = await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'empty',
  });
  await pglite.query("update seasons set status = 'active' where id = $1", [emptySeasonId]);
});
afterAll(async () => {
  await pglite.close();
});

describe('listPublicBracket', () => {
  it("fills the season's bracket and names its teams", async () => {
    const found = await inLeague(league.leagueId, (scope) => listPublicBracket(scope, seasonId));
    expect(found?.view.filled).toEqual([
      { slotId: '1-1', home: team['Hawks'], away: team['Wolves'], winner: team['Hawks'] },
      { slotId: '1-2', home: team['Owls'], away: team['Bears'], winner: null },
      { slotId: '2-1', home: team['Hawks'], away: null, winner: null },
    ]);
    expect(found?.teams.map((t) => t.name).sort()).toEqual(['Bears', 'Hawks', 'Owls', 'Wolves']);
  });

  it('none for a season the public may not see, or with no bracket', async () => {
    await inLeague(league.leagueId, async (scope) => {
      expect(await listPublicBracket(scope, draftSeasonId)).toBeUndefined();
      expect(await listPublicBracket(scope, emptySeasonId)).toBeUndefined();
    });
  });

  it("never another league's, though its bracket is laid out beside", async () => {
    await inLeague(league.leagueId, async (scope) => {
      expect(await listPublicBracket(scope, otherSeasonId)).toBeUndefined();
    });
    const theirs = await inLeague(other.leagueId, (scope) =>
      listPublicBracket(scope, otherSeasonId),
    );
    expect(theirs?.teams.map((t) => t.name)).not.toContain('Hawks');
    expect(theirs?.view.filled[0]?.winner).toBe(team['Elsewhere 1']);
  });
});
