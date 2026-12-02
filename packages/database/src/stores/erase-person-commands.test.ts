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
  asApp,
  freshSchema,
  newAccount,
  newGame,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newStage,
  newTeam,
  one,
  refused,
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
    // Step 2.75 fix 1: a people-import preview waiting to be applied names them too.
    await pglite.query(
      `insert into imports (league_id, season_id, kind, status, account_id, report)
       values ($1, $2, 'people', 'ready', $3, $4)`,
      [
        a.leagueId,
        seasonId,
        a.ownerId,
        JSON.stringify({
          version: 1,
          rows: [{ firstName: 'Zebulon', lastName: 'Quarrington', birthDate: '2013-07-19' }],
        }),
      ],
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
  it("deletes a child's family profile no other league's person links to, and keeps one another does (S-141)", async () => {
    const a = await newLeague(pglite);
    const b = await newLeague(pglite);
    const parent = await newAccount(pglite);
    const profileOf = async (first: string, born: string) => {
      const { id } = await one<{ id: string }>(
        pglite,
        'insert into profiles (first_name, last_name, birth_date) values ($1, $2, $3) returning id',
        [first, 'Ellis0', born],
      );
      await pglite.query(
        "insert into profile_access (account_id, profile_id, relation) values ($1, $2, 'guardian')",
        [parent, id],
      );
      return id;
    };
    const jordan = await profileOf('Jordan', '2014-02-03');
    const riley = await profileOf('Riley', '2015-06-07');
    const child = await newPerson(pglite, a.leagueId, { firstName: 'Jordan', lastName: 'Ellis0' });
    const sibling = await newPerson(pglite, a.leagueId, { firstName: 'Riley', lastName: 'Ellis0' });
    const elsewhere = await newPerson(pglite, b.leagueId, {
      firstName: 'Riley',
      lastName: 'Ellis0',
    });
    await pglite.query(
      `update people set profile_id = case id when $1 then $3::uuid else $4::uuid end,
         birth_date = case id when $1 then date '2014-02-03' else date '2015-06-07' end
       where id in ($1, $2, $5)`,
      [child, sibling, jordan, riley, elsewhere],
    );
    const count = async (text: string, params: unknown[]) =>
      (await pglite.query(text, params)).rows.length;

    for (const personId of [child, sibling]) {
      expect(await erasePerson(as(a), { personId, reason: 'guardianAsked' }, deps)).toMatchObject({
        ok: true,
      });
    }

    // Linked to no other person: the profile and who may use it are gone with the record.
    expect(await count('select 1 from profiles where id = $1', [jordan])).toBe(0);
    expect(await count('select 1 from profile_access where profile_id = $1', [jordan])).toBe(0);
    expect(await rowsHolding('2014-02-03')).toEqual([]);
    // Another league's person still links to it: it stays, the family's (S-141).
    expect(await count('select 1 from profiles where id = $1', [riley])).toBe(1);
    expect(await count('select 1 from profile_access where profile_id = $1', [riley])).toBe(1);
    expect(await one(pglite, 'select profile_id from people where id = $1', [elsewhere])).toEqual({
      profile_id: riley,
    });
    // The parent's own account stays: it is the parent's, not the child's.
    expect(await count('select 1 from accounts where id = $1', [parent])).toBe(1);
  });
  it("keeps an adult account's own profile, and still deletes a child's family profile (S-141)", async () => {
    const a = await newLeague(pglite);
    const adult = await newAccount(pglite, 'casey.own@example.test');
    await pglite.query("update accounts set sign_in_id = 'made-up-sign-in-casey' where id = $1", [
      adult,
    ]);
    const profileOf = async (first: string, born: string, relation: 'self' | 'guardian') => {
      const { id } = await one<{ id: string }>(
        pglite,
        'insert into profiles (first_name, last_name, birth_date) values ($1, $2, $3) returning id',
        [first, 'Owen0', born],
      );
      await pglite.query(
        'insert into profile_access (account_id, profile_id, relation) values ($1, $2, $3)',
        [adult, id, relation],
      );
      return id;
    };
    const own = await profileOf('Casey', '1990-04-05', 'self');
    const kid = await profileOf('Sam', '2016-08-09', 'guardian');
    const casey = await newPerson(pglite, a.leagueId, { firstName: 'Casey', lastName: 'Owen0' });
    const sam = await newPerson(pglite, a.leagueId, { firstName: 'Sam', lastName: 'Owen0' });
    await pglite.query(
      `update people set profile_id = case id when $1 then $3::uuid else $4::uuid end,
         birth_date = case id when $1 then date '1990-04-05' else date '2016-08-09' end
       where id in ($1, $2)`,
      [casey, sam, own, kid],
    );
    const count = async (text: string, params: unknown[]) =>
      (await pglite.query(text, params)).rows.length;

    for (const [personId, reason] of [
      [casey, 'personAsked'],
      [sam, 'guardianAsked'],
    ] as const) {
      expect(await erasePerson(as(a), { personId, reason }, deps)).toMatchObject({ ok: true });
    }

    // The league's copy is gone from both records.
    expect(
      await one(pglite, 'select first_name, profile_id from people where id = $1', [casey]),
    ).toEqual({
      first_name: '',
      profile_id: null,
    });
    // The adult's own profile and their hold on it stay: the account's, not the league's.
    expect(await count('select 1 from profiles where id = $1', [own])).toBe(1);
    expect(
      await count(
        "select 1 from profile_access where profile_id = $1 and account_id = $2 and relation = 'self'",
        [own, adult],
      ),
    ).toBe(1);
    // The account still signs in: its row, address and sign-in link are as they were.
    expect(
      await one(pglite, 'select email, sign_in_id from accounts where id = $1', [adult]),
    ).toEqual({
      email: 'casey.own@example.test',
      sign_in_id: 'made-up-sign-in-casey',
    });
    // The child's family profile, used by nobody else, still goes with the record.
    expect(await count('select 1 from profiles where id = $1', [kid])).toBe(0);
    expect(await count('select 1 from profile_access where profile_id = $1', [kid])).toBe(0);
  });

  it('matches an address and a name only whole: al@ keeps sal@, "Al Bo" keeps "Hal Bot" (T-532)', async () => {
    const a = await newLeague(pglite);
    const season = await newSeason(pglite, a.leagueId, a.defaultProgramId);
    const personId = await newPerson(pglite, a.leagueId, { firstName: 'Al', lastName: 'Bo' });
    await pglite.query(
      `update people set contact_email = 'al@example.test', birth_date = '2011-08-09' where id = $1`,
      [personId],
    );
    const upload = (fileName: string, text: string) =>
      one<{ id: string }>(
        pglite,
        `insert into imports (league_id, season_id, kind, account_id, file_name, report)
         values ($1, $2, 'fixtures', $3, $4, $5::jsonb) returning id`,
        [a.leagueId, season, a.ownerId, fileName, JSON.stringify({ version: 1, upload: text })],
      );
    const sal = await upload('sal@example.test.csv', 'contact\nsal@example.test');
    const longer = await upload('week.csv', 'contact\nal@example.testing, val@example.test');
    const hal = await upload('hal.csv', 'round\nHal Bot Cup (born 2011-08-09)');
    const whole = await upload('al.csv', 'contact\nwrite to Al@Example.test.');
    const reportOf = (id: string) =>
      one(pglite, 'select file_name, report from imports where id = $1', [id]);
    const before = await Promise.all([sal, longer, hal].map((row) => reportOf(row.id)));

    expect(await erasePerson(as(a), { personId, reason: 'personAsked' }, deps)).toMatchObject({
      ok: true,
    });

    expect(await Promise.all([sal, longer, hal].map((row) => reportOf(row.id)))).toEqual(before);
    expect(await reportOf(whole.id)).toMatchObject({ file_name: null });
  });

  it('answers already-erased to a second erasure and logs it once (T-550)', async () => {
    const a = await newLeague(pglite);
    const personId = await newPerson(pglite, a.leagueId, {
      firstName: 'Twice',
      lastName: 'Tapped',
    });
    expect(await erasePerson(as(a), { personId, reason: 'personAsked' }, deps)).toMatchObject({
      ok: true,
    });
    expect(await erasePerson(as(a), { personId, reason: 'personAsked' }, deps)).toMatchObject({
      error: { code: 'already-erased' },
    });
    const { rows } = await pglite.query(
      "select 1 from activity_log where league_id = $1 and action = 'people.erase_person'",
      [a.leagueId],
    );
    expect(rows).toHaveLength(1);
  });

  it("refuses at the database anyone but the league's owner or an admin (T-551)", async () => {
    const a = await newLeague(pglite);
    const personId = await newPerson(pglite, a.leagueId, { firstName: 'Kept', lastName: 'Safe' });
    const registrar = await newAccount(pglite);
    const admin = await newAccount(pglite);
    await pglite.query(
      `insert into role_grants (league_id, account_id, role) values ($1, $2, 'registrar'), ($1, $3, 'admin')`,
      [a.leagueId, registrar, admin],
    );
    const call = (account: string | undefined) =>
      asApp(pglite, { league: a.leagueId, ...(account === undefined ? {} : { account }) }, (tx) =>
        one<{ erased: string }>(tx, 'select public.empty_person($1, $2) as erased', [
          a.leagueId,
          personId,
        ]),
      );
    await expect(call(undefined)).rejects.toMatchObject(refused.privilege);
    await expect(call(registrar)).rejects.toMatchObject(refused.privilege);
    expect(await one(pglite, 'select first_name from people where id = $1', [personId])).toEqual({
      first_name: 'Kept',
    });
    expect(await call(admin)).toEqual({ erased: 'erased' });
    expect(await call(a.ownerId)).toEqual({ erased: 'already-erased' });
  });

  it('reads a line break or a tab in a report as a space, both ways (T-532)', async () => {
    const make = async (email: string) => {
      const l = await newLeague(pglite);
      const season = await newSeason(pglite, l.leagueId, l.defaultProgramId);
      const personId = await newPerson(pglite, l.leagueId, { firstName: 'Al', lastName: 'Bo' });
      await pglite.query(
        `update people set contact_email = $2, birth_date = '2011-08-09' where id = $1`,
        [personId, email],
      );
      const upload = (text: string) =>
        one<{ id: string }>(
          pglite,
          `insert into imports (league_id, season_id, kind, account_id, file_name, report)
           values ($1, $2, 'fixtures', $3, 'week.csv', $4::jsonb) returning id`,
          [l.leagueId, season, l.ownerId, JSON.stringify({ version: 1, upload: text })],
        );
      return { l, personId, upload };
    };
    const fileOf = (id: string) => one(pglite, 'select file_name from imports where id = $1', [id]);

    // The address and the name with the birth date each begin a line: cleared for al@.
    const al = await make('al@example.test');
    const mailed = await al.upload('contact\nal@example.test');
    const listed = await al.upload('players\tAl Bo 2011-08-09');
    expect(
      await erasePerson(as(al.l), { personId: al.personId, reason: 'personAsked' }, deps),
    ).toMatchObject({ ok: true });
    expect(await fileOf(mailed.id)).toEqual({ file_name: null });
    expect(await fileOf(listed.id)).toEqual({ file_name: null });

    // The same report is not about nal@: the n is the line break's, not the address's.
    const nal = await make('nal@example.test');
    const other = await nal.upload('contact\nal@example.test');
    expect(
      await erasePerson(as(nal.l), { personId: nal.personId, reason: 'personAsked' }, deps),
    ).toMatchObject({ ok: true });
    expect(await fileOf(other.id)).toEqual({ file_name: 'week.csv' });
  });

  it('empties through the purge only a person binned longer than the bin keeps (T-552)', async () => {
    const a = await newLeague(pglite);
    const personId = await newPerson(pglite, a.leagueId, { firstName: 'Just', lastName: 'Binned' });
    const binned = (when: string) =>
      pglite.query(`update people set deleted_at = now() - $2::interval where id = $1`, [
        personId,
        when,
      ]);
    const purge = () =>
      asApp(pglite, { league: a.leagueId }, (tx) =>
        one<{ erased: string }>(tx, 'select public.empty_binned_person($1) as erased', [personId]),
      );
    await binned('1 second');
    expect(await purge()).toEqual({ erased: 'not-found' });
    await binned('29 days');
    expect(await purge()).toEqual({ erased: 'not-found' });
    expect(await one(pglite, 'select first_name from people where id = $1', [personId])).toEqual({
      first_name: 'Just',
    });
    await binned('31 days');
    expect(await purge()).toEqual({ erased: 'erased' });
  });
});
