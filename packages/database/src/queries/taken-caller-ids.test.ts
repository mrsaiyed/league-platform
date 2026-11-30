// Step 2.231 (c), D-L10, T-805: an id the caller supplies that is already taken gets one
// answer whichever league holds it, the scope's own or another: the answer an id that is
// nowhere to be had gets, so no answer tells where an id lives. The three writes that take
// a caller's id: a publication's rounds and games, and a player added at the scorer's table.
// Nothing is changed in either league.
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newPerson,
  newRound,
  newSeason,
  newStage,
  newTeam,
  one,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { insertPublishedGames } from './insert-published-games.ts';
import { insertRounds } from './insert-rounds.ts';
import { insertTablePlayer } from './insert-table-player.ts';

type Made = MadeLeague & {
  seasonId: string;
  homeId: string;
  awayId: string;
  gameId: string;
  roundId: string;
  personId: string;
};

let pglite: PGlite;
let db: DatabaseHandle;
let own: Made;
let other: Made;

async function leagueWithRecords(): Promise<Made> {
  const league = await newLeague(pglite);
  const seasonId = await newSeason(pglite, league.leagueId, league.defaultProgramId);
  const homeId = await newTeam(pglite, league.leagueId, seasonId);
  const awayId = await newTeam(pglite, league.leagueId, seasonId);
  const stageId = await newStage(pglite, league.leagueId, seasonId);
  const gameId = await newGame(pglite, {
    leagueId: league.leagueId,
    seasonId,
    stageId,
    homeTeamId: homeId,
    awayTeamId: awayId,
  });
  const roundId = await newRound(pglite, league.leagueId, seasonId, 1);
  const personId = await newPerson(pglite, league.leagueId);
  return { ...league, seasonId, homeId, awayId, gameId, roundId, personId };
}

const counts = async () =>
  one<{ games: number; rounds: number; people: number }>(
    pglite,
    `select (select count(*)::int from games) as games,
            (select count(*)::int from rounds) as rounds,
            (select count(*)::int from people) as people`,
  );

beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  own = await leagueWithRecords();
  other = await leagueWithRecords();
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const inOwn = <T>(work: (scope: LeagueScope) => Promise<T>) =>
  withTransaction(db, { leagueId: own.leagueId }, work);

describe('an id the caller supplies that is already taken (T-805)', () => {
  it('a round: none added, whichever league holds the id', async () => {
    const before = await counts();
    const answers = await inOwn(async (scope) => [
      await insertRounds(scope, own.seasonId, [
        { id: own.roundId, number: 7, label: null, date: null },
      ]),
      await insertRounds(scope, own.seasonId, [
        { id: other.roundId, number: 8, label: null, date: null },
      ]),
    ]);
    expect(answers).toEqual([0, 0]);
    expect(await counts()).toEqual(before);
  });

  it('a game: none made, whichever league holds the id', async () => {
    const before = await counts();
    const game = (id: string) => ({
      id,
      roundId: null,
      date: '2026-12-05',
      time: '10:00',
      venueId: null,
      court: null,
      homeTeamId: own.homeId,
      awayTeamId: own.awayId,
      captureMode: 'final' as const,
    });
    const answers = await inOwn(async (scope) => [
      await insertPublishedGames(scope, own.seasonId, [game(own.gameId)]),
      await insertPublishedGames(scope, own.seasonId, [game(other.gameId)]),
    ]);
    expect(answers).toEqual([0, 0]);
    // The control: a fresh id is made, so the two zeros above are the clash's answer.
    expect(
      await inOwn((scope) => insertPublishedGames(scope, own.seasonId, [game(randomUUID())])),
    ).toBe(1);
    expect((await counts()).games).toBe(before.games + 1);
    expect(
      await one<{ league_id: string }>(pglite, 'select league_id from games where id = $1', [
        other.gameId,
      ]),
    ).toEqual({ league_id: other.leagueId });
  });

  it("a player at the scorer's table: one refusal, whichever league holds the id", async () => {
    const before = await counts();
    const player = (personId: string) => ({
      personId,
      teamId: own.homeId,
      gameId: own.gameId,
      jerseyNumber: '9',
      firstName: 'Made-up',
      lastName: 'Player',
      needsReview: true,
    });
    const answers = await inOwn(async (scope) => [
      await insertTablePlayer(scope, player(own.personId)),
      await insertTablePlayer(scope, player(other.personId)),
    ]);
    expect(answers).toEqual(['id-taken', 'id-taken']);
    expect(await counts()).toEqual(before);
    expect(
      await one<{ league_id: string }>(pglite, 'select league_id from people where id = $1', [
        other.personId,
      ]),
    ).toEqual({ league_id: other.leagueId });
  });
});
