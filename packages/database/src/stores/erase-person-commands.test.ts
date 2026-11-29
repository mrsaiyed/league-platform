// people.erase_person against the real database (step 2.114, T-527): the person on a
// roster with a game line is emptied in place; afterwards no row of any table, and so
// no query of any role, holds their name, birth date or email; the game, its lines, the
// team's totals and the standings rows are as they were; another league's person of the
// same name is untouched. An import whose file repeats them loses its file name and
// report (T-531).
import type { PGlite } from '@electric-sql/pglite';
import { erasePerson, type AccessTx, type CommandDeps } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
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
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<AccessTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope) => ({
    jobs: { enqueue: async () => {} },
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const as = (league: MadeLeague) => ({
  leagueId: league.leagueId,
  accountId: league.ownerId,
  requestId: 'r-erase',
});

/** Every row of every table in the database's own schemas, as text, that holds `text`. */
async function rowsHolding(text: string): Promise<string[]> {
  const tables = await pglite.query<{ name: string }>(
    `select format('%I.%I', table_schema, table_name) as name from information_schema.tables
     where table_type = 'BASE TABLE' and table_schema in ('public', 'platform', 'sign_in')`,
  );
  const found: string[] = [];
  for (const { name } of tables.rows) {
    const { rows } = await pglite.query<{ row: string }>(
      `select row_to_json(t)::text as row from ${name} t where row_to_json(t)::text ilike $1`,
      [`%${text}%`],
    );
    found.push(...rows.map((r) => `${name}: ${r.row}`));
  }
  return found;
}

/** The game, its lines, the roster and the standings rows, to compare before and after. */
async function history(league: MadeLeague) {
  const tables = ['games', 'player_game_stats', 'roster_entries', 'standings_rows', 'teams'];
  const out: Record<string, unknown> = {};
  for (const table of tables) {
    const { rows } = await pglite.query(
      `select to_jsonb(t) - 'version' - 'updated_at' as row from ${table} t
       where league_id = $1 order by id`,
      [league.leagueId],
    );
    out[table] = rows;
  }
  return out;
}

describe('people.erase_person (T-527)', () => {
  it('empties the person in place; their name, birth date and email are in no row afterwards', async () => {
    const a = await newLeague(pglite);
    const b = await newLeague(pglite);
    const seasonId = await newSeason(pglite, a.leagueId, a.defaultProgramId);
    const home = await newTeam(pglite, a.leagueId, seasonId);
    const gameId = await newGame(pglite, {
      leagueId: a.leagueId,
      seasonId,
      stageId: await newStage(pglite, a.leagueId, seasonId),
      homeTeamId: home,
      awayTeamId: await newTeam(pglite, a.leagueId, seasonId),
      columns: { status: 'live', capture_mode: 'live', home_score: 31, away_score: 27 },
    });
    const name = { firstName: 'Zebulon', lastName: 'Quarrington' };
    const personId = await newPerson(pglite, a.leagueId, name);
    const sameName = await newPerson(pglite, b.leagueId, name);
    await pglite.query(
      `update people set contact_email = 'zeb.q@example.test', birth_date = '2013-07-19'
       where id = $1`,
      [personId],
    );
    await newRosterEntry(pglite, a.leagueId, home, personId, { jersey: '23' });
    await pglite.query(
      `insert into player_game_stats (league_id, game_id, team_id, person_id, played, stats)
       values ($1, $2, $3, $4, true, '{"points": 14}')`,
      [a.leagueId, gameId, home, personId],
    );
    await pglite.query(
      `insert into invitations (league_id, email, role, token_hash, expires_at)
       values ($1, 'Zeb.Q@example.test', 'editor', $2, now() + interval '7 days')`,
      [a.leagueId, 'e'.repeat(64)],
    );
    const before = await history(a);

    expect(await erasePerson(as(a), { personId, reason: 'guardianAsked' }, deps)).toEqual({
      ok: true,
      value: { personId },
    });

    expect(await rowsHolding('Quarrington')).toEqual([expect.stringContaining(sameName)]);
    expect(await rowsHolding('zeb.q@example')).toEqual([]);
    expect(await rowsHolding('2013-07-19')).toEqual([]);
    expect(await history(a)).toEqual(before);
    expect(
      await one(pglite, 'select first_name, visibility from people where id = $1', [personId]),
    ).toEqual({ first_name: '', visibility: 'removed' });
    expect(
      await one(pglite, "select details from activity_log where action = 'people.erase_person'"),
    ).toEqual({ details: { reason: 'guardianAsked' } });
  });

  it('clears an import that repeats them, and only such an import of their league (T-531)', async () => {
    const a = await newLeague(pglite);
    const b = await newLeague(pglite);
    const seasonA = await newSeason(pglite, a.leagueId, a.defaultProgramId);
    const seasonB = await newSeason(pglite, b.leagueId, b.defaultProgramId);
    const name = { firstName: 'Ottoline', lastName: 'Vanderhaegen' };
    const personId = await newPerson(pglite, a.leagueId, name);
    await newPerson(pglite, b.leagueId, name);
    await pglite.query(
      `update people set contact_email = 'otto.v@example.test', birth_date = '2014-03-02'
       where id = $1`,
      [personId],
    );
    const upload = (
      league: MadeLeague,
      season: string,
      fileName: string,
      text: string,
      created: Record<string, unknown> = { version: 1 },
    ) =>
      one<{ id: string }>(
        pglite,
        `insert into imports (league_id, season_id, kind, account_id, file_name, report, created)
         values ($1, $2, 'fixtures', $3, $4, $5::jsonb, $6::jsonb) returning id`,
        [
          league.leagueId,
          season,
          league.ownerId,
          fileName,
          JSON.stringify({ version: 1, upload: text }),
          JSON.stringify(created),
        ],
      );
    const naming = await upload(
      a,
      seasonA,
      'cup.csv',
      'date,home,away,round\n2027-01-09,A,B,Ottoline Vanderhaegen Cup (born 2014-03-02)',
    );
    const byId = await upload(a, seasonA, 'week-2.csv', 'date,home,away\n2027-01-16,A,B', {
      version: 1,
      people: [personId],
    });
    // A full name alone is not enough: an unrelated person can share it (T-532).
    const nameOnly = await upload(a, seasonA, 'shield.csv', 'round\nOttoline Vanderhaegen Shield');
    const byEmail = await upload(
      a,
      seasonA,
      'OTTO.V@example.test.csv',
      'date,home,away\n2027-01-09,A,B',
    );
    const plain = await upload(a, seasonA, 'week-1.csv', 'date,home,away\n2027-01-09,A,B');
    const otherLeague = await upload(b, seasonB, 'cup.csv', 'round\nOttoline Vanderhaegen Cup');
    const reportOf = (id: string) =>
      one(pglite, 'select file_name, report from imports where id = $1', [id]);
    const plainBefore = await reportOf(plain.id);
    const otherBefore = await reportOf(otherLeague.id);

    expect(await erasePerson(as(a), { personId, reason: 'personAsked' }, deps)).toMatchObject({
      ok: true,
    });

    for (const cleared of [naming, byEmail, byId]) {
      expect(await reportOf(cleared.id)).toEqual({
        file_name: null,
        report: expect.objectContaining({ version: 1, fixtures: [], rowsRead: 0 }),
      });
    }
    expect(await reportOf(plain.id)).toEqual(plainBefore);
    expect(await reportOf(nameOnly.id)).toEqual({
      file_name: 'shield.csv',
      report: { version: 1, upload: 'round\nOttoline Vanderhaegen Shield' },
    });
    expect(await reportOf(otherLeague.id)).toEqual(otherBefore);
    expect((await rowsHolding('Vanderhaegen')).filter((row) => row.includes(a.leagueId))).toEqual([
      expect.stringContaining(nameOnly.id),
    ]);
    expect(await rowsHolding('2014-03-02')).toEqual([]);
    expect(await rowsHolding('otto.v@example')).toEqual([]);
    // The activity log's summary is only ever its action's message key (activity.ts).
    const { rows } = await pglite.query(
      "select summary from activity_log where summary <> 'activity.' || action",
    );
    expect(rows).toEqual([]);
  });

  it('keeps an unrelated import that shares only a short common full name (T-532)', async () => {
    const a = await newLeague(pglite);
    const season = await newSeason(pglite, a.leagueId, a.defaultProgramId);
    const personId = await newPerson(pglite, a.leagueId, { firstName: 'Sam', lastName: 'Ali' });
    await pglite.query(
      `update people set contact_email = 'sam.ali@example.test', birth_date = '2012-05-04'
       where id = $1`,
      [personId],
    );
    const { id } = await one<{ id: string }>(
      pglite,
      `insert into imports (league_id, season_id, kind, account_id, file_name, report)
       values ($1, $2, 'fixtures', $3, 'sam ali.csv', $4::jsonb) returning id`,
      [a.leagueId, season, a.ownerId, JSON.stringify({ version: 1, upload: 'coach\nSam Ali' })],
    );

    expect(await erasePerson(as(a), { personId, reason: 'personAsked' }, deps)).toMatchObject({
      ok: true,
    });

    expect(await one(pglite, 'select file_name, report from imports where id = $1', [id])).toEqual({
      file_name: 'sam ali.csv',
      report: { version: 1, upload: 'coach\nSam Ali' },
    });
  });
  it("does not reach another league's person", async () => {
    const a = await newLeague(pglite);
    const b = await newLeague(pglite);
    const theirs = await newPerson(pglite, b.leagueId, { firstName: 'Kept', lastName: 'Whole' });
    expect(
      await erasePerson(as(a), { personId: theirs, reason: 'personAsked' }, deps),
    ).toMatchObject({ error: { code: 'person-not-found' } });
    expect(await one(pglite, 'select first_name from people where id = $1', [theirs])).toEqual({
      first_name: 'Kept',
    });
  });
});
