// removeImportedPeople (step 2.75): removes exactly what a people import made while it is as
// made; anything changed since, and nothing is removed. Another league's rows are never
// touched, even when their ids are named.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newStage,
  newTeam,
  one,
} from '../schema/schema.test-helper.ts';
import { removeImportedPeople } from './remove-imported-people.ts';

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

/** A league with what an import made: two people on a new team, and one on an old team. */
async function imported() {
  const league = await newLeague(pglite);
  const L = league.leagueId;
  const seasonId = await newSeason(pglite, L, league.defaultProgramId);
  const oldTeam = await newTeam(pglite, L, seasonId);
  const newOne = await newTeam(pglite, L, seasonId);
  const people = [
    await newPerson(pglite, L),
    await newPerson(pglite, L),
    await newPerson(pglite, L),
  ];
  const entries = [
    await newRosterEntry(pglite, L, newOne, people[0] as string),
    await newRosterEntry(pglite, L, newOne, people[1] as string),
    await newRosterEntry(pglite, L, oldTeam, people[2] as string),
  ];
  return {
    L,
    seasonId,
    oldTeam,
    newOne,
    people,
    created: { version: 1 as const, personIds: people, teamIds: [newOne], entryIds: entries },
  };
}

const count = async (table: string, ids: readonly string[]) =>
  (
    await one<{ n: number }>(pglite, `select count(*)::int as n from ${table} where id = any($1)`, [
      ids,
    ])
  ).n;

const remove = (leagueId: string, created: Parameters<typeof removeImportedPeople>[1]) =>
  withTransaction(db, { leagueId }, (scope) => removeImportedPeople(scope, created));

describe('removeImportedPeople', () => {
  it('removes the people, teams and roster places as made', async () => {
    const made = await imported();
    expect(await remove(made.L, made.created)).toBe('removed');
    expect(await count('people', made.people)).toBe(0);
    expect(await count('teams', [made.newOne])).toBe(0);
    expect(await count('roster_entries', made.created.entryIds)).toBe(0);
    expect(await count('teams', [made.oldTeam])).toBe(1);
  });

  const changes: readonly (readonly [
    string,
    (m: Awaited<ReturnType<typeof imported>>) => Promise<unknown>,
  ])[] = [
    [
      'a person fixed',
      (m) => pglite.query('update people set version = 2 where id = $1', [m.people[0]]),
    ],
    [
      'a person binned',
      (m) => pglite.query('update people set deleted_at = now() where id = $1', [m.people[1]]),
    ],
    [
      'a person on another team too',
      (m) => newRosterEntry(pglite, m.L, m.oldTeam, m.people[0] as string),
    ],
    [
      'a team renamed',
      (m) => pglite.query('update teams set version = 2 where id = $1', [m.newOne]),
    ],
    [
      'a team given a game',
      async (m) =>
        newGame(pglite, {
          leagueId: m.L,
          seasonId: m.seasonId,
          stageId: await newStage(pglite, m.L, m.seasonId),
          homeTeamId: m.newOne,
          awayTeamId: m.oldTeam,
        }),
    ],
    [
      'a team in a draft',
      (m) =>
        pglite.query(
          `insert into schedule_drafts (league_id, season_id, changes) values ($1, $2, $3)`,
          [m.L, m.seasonId, JSON.stringify({ version: 1, changes: [{ teamId: m.newOne }] })],
        ),
    ],
    [
      'a player marked left',
      (m) =>
        pglite.query(`update roster_entries set left_on = '2026-12-01' where id = $1`, [
          m.created.entryIds[2],
        ]),
    ],
  ];
  for (const [what, change] of changes) {
    it(`removes nothing once ${what}`, async () => {
      const made = await imported();
      await change(made);
      expect(await remove(made.L, made.created)).toBe('changed');
      expect(await count('people', made.people)).toBe(3);
      expect(await count('teams', [made.newOne])).toBe(1);
      expect(await count('roster_entries', made.created.entryIds)).toBe(3);
    });
  }

  it('keeps the place of someone already in the league once they played for the team', async () => {
    const made = await imported();
    const existing = await newPerson(pglite, made.L);
    const place = await newRosterEntry(pglite, made.L, made.oldTeam, existing);
    const created = { ...made.created, entryIds: [...made.created.entryIds, place] };
    const otherTeam = await newTeam(pglite, made.L, made.seasonId);
    const gameId = await newGame(pglite, {
      leagueId: made.L,
      seasonId: made.seasonId,
      stageId: await newStage(pglite, made.L, made.seasonId),
      homeTeamId: made.oldTeam,
      awayTeamId: otherTeam,
    });
    await pglite.query(
      `insert into player_game_stats (league_id, game_id, team_id, person_id, played)
        values ($1, $2, $3, $4, true)`,
      [made.L, gameId, made.oldTeam, existing],
    );
    expect(await remove(made.L, created)).toBe('changed');
    expect(await count('roster_entries', [place])).toBe(1);
    expect(await count('people', made.people)).toBe(3);
  });

  it("never removes another league's rows, even named", async () => {
    const made = await imported();
    const other = await newLeague(pglite);
    expect(await remove(other.leagueId, made.created)).toBe('changed');
    expect(await count('people', made.people)).toBe(3);
    expect(await count('teams', [made.newOne])).toBe(1);
    expect(await count('roster_entries', made.created.entryIds)).toBe(3);
  });
});
