// A league's export against the real database (step 2.132): the demo-shaped league read back
// from its zip has every team, person and game; a second league's rows are not in it; a
// cell a spreadsheet would run comes out as text; the job's work run twice makes one export.
// Every export query's fence is in ../isolation (exports-cases.test-helper.ts).
import type { PGlite } from '@electric-sql/pglite';
import { buildLeagueExport, readZipFile, type ExportsTx } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { demoLeague } from '../seed/demo-league-data.ts';
import { seedDemoLeagueInto } from '../seed/seed-demo-league.ts';
import { exportsStore } from './exports-store.ts';
import { jobsStore } from './jobs-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let run: ReturnType<typeof commandTransaction<ExportsTx>>;
let demo: { leagueId: string; ownerId: string };
let other: { leagueId: string; ownerId: string; teamId: string; personId: string };
const now = new Date('2026-11-29T10:00:00Z');

beforeAll(async () => {
  pglite = await freshSchema();
  await seedDemoLeagueInto(pglite);
  demo = await one(
    pglite,
    `select id as "leagueId", owner_account_id as "ownerId" from leagues where slug = $1`,
    [demoLeague.slug],
  );
  // A second league, its team and person named so they would show if they leaked, and a
  // name a spreadsheet would run as a formula.
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const team = await one<{ id: string }>(
    pglite,
    `insert into teams (league_id, season_id, slug, name, stats_visibility)
       values ($1, $2, 'leak', 'Otherleague Leak', 'everyone')
     returning id`,
    [made.leagueId, seasonId],
  );
  const person = await one<{ id: string }>(
    pglite,
    `insert into people (league_id, first_name, last_name) values ($1, '=1+1', 'Otherleague')
     returning id`,
    [made.leagueId],
  );
  other = { leagueId: made.leagueId, ownerId: made.ownerId, teamId: team.id, personId: person.id };
  db = createDatabase({ kind: 'pglite', pglite });
  run = commandTransaction(db, (scope) => ({
    jobs: jobsStore(scope),
    exports: exportsStore(scope),
  }));
}, 180_000);
afterAll(async () => {
  await db?.close();
  await pglite?.close();
});

const as = (leagueId: string) => ({ leagueId, accountId: null, requestId: 'r-1' });
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

async function exported(league: { leagueId: string; ownerId: string }, requestKey: string) {
  const asked = await run(as(league.leagueId), (tx) =>
    tx.exports.insert({ accountId: league.ownerId, requestKey }),
  );
  const built = await run(as(league.leagueId), (tx) => buildLeagueExport(tx, asked.id, now));
  const file = await run(as(league.leagueId), (tx) => tx.exports.findFile(asked.id));
  if (file === undefined) throw new Error('no file');
  const files = Object.fromEntries(
    readZipFile(file.file).map((e) => [e.name, decoder.decode(e.bytes)]),
  );
  return { asked, built, file, files };
}

const ids = async (sql: string, leagueId: string) =>
  (await pglite.query<{ id: string }>(sql, [leagueId])).rows.map((r) => r.id);

describe("a league's export (step 2.132)", () => {
  it('holds every team, person and game of the demo-shaped league, and nothing of another', async () => {
    const { built, file, files } = await exported(demo, 'demo-1');
    expect(built).toBe('built');
    expect(file).toMatchObject({ accountId: demo.ownerId, fileName: 'export-2026-11-29.zip' });
    expect(file.expiresAt).toEqual(new Date(now.getTime() + 24 * 3600_000));
    const teams = await ids(
      'select id from teams where league_id = $1 and deleted_at is null',
      demo.leagueId,
    );
    const people = await ids(
      'select id from people where league_id = $1 and deleted_at is null and merged_into_id is null',
      demo.leagueId,
    );
    const games = await ids(
      'select id from games where league_id = $1 and deleted_at is null',
      demo.leagueId,
    );
    expect(teams.length).toBeGreaterThan(10);
    expect(people.length).toBeGreaterThan(50);
    expect(games.length).toBeGreaterThan(30);
    const lines = (name: string) => (files[name] ?? '').split('\r\n').filter((l) => l !== '');
    expect(lines('teams.csv')).toHaveLength(teams.length + 1);
    expect(lines('people.csv')).toHaveLength(people.length + 1);
    expect(lines('games.csv')).toHaveLength(games.length + 1);
    for (const id of teams) expect(files['teams.csv']).toContain(id);
    for (const id of people) expect(files['people.csv']).toContain(id);
    for (const id of games) expect(files['games.csv']).toContain(id);
    expect(lines('statistics.csv').length).toBeGreaterThan(1);
    expect(lines('standings.csv').length).toBeGreaterThan(1);
    expect(lines('rosters.csv').length).toBeGreaterThan(people.length / 2);
    const all = Object.values(files).join('\n');
    expect(all).not.toContain('Otherleague');
    expect(all).not.toContain(other.teamId);
    expect(all).not.toContain(other.personId);
    expect(all).not.toContain(other.leagueId);
  }, 60_000);

  it('writes a cell a spreadsheet would run as text', async () => {
    const { files } = await exported(other, 'other-1');
    expect(files['people.csv']).toContain(`${other.personId},'=1+1,Otherleague,`);
    expect(files['teams.csv']).toContain('Otherleague Leak');
  });

  it('run twice for one request makes one export, and asking twice makes one request', async () => {
    const first = await exported(other, 'other-2');
    const again = await run(as(other.leagueId), (tx) =>
      tx.exports.insert({ accountId: other.ownerId, requestKey: 'other-2' }),
    );
    expect(again).toEqual({ id: first.asked.id, version: 2, made: false });
    const second = await run(as(other.leagueId), (tx) =>
      buildLeagueExport(tx, first.asked.id, new Date(now.getTime() + 60_000)),
    );
    expect(second).toBe('nothing-to-do');
    const rows = await pglite.query<{ n: number; ready: Date }>(
      `select count(*)::int as n, max(ready_at) as ready from exports
       where league_id = $1 and request_key = 'other-2'`,
      [other.leagueId],
    );
    expect(rows.rows[0]).toEqual({ n: 1, ready: now });
  });

  it('is not found from another league, by its id or its file', async () => {
    const { asked } = await exported(other, 'other-3');
    expect(await run(as(demo.leagueId), (tx) => tx.exports.find(asked.id))).toBeUndefined();
    expect(await run(as(demo.leagueId), (tx) => tx.exports.findFile(asked.id))).toBeUndefined();
  });

  it('an expired export keeps its record and loses its file', async () => {
    const { asked } = await exported(other, 'other-4');
    const record = await run(as(other.leagueId), (tx) => tx.exports.find(asked.id));
    expect(record?.status).toBe('ready');
    const saved = await run(as(other.leagueId), (tx) =>
      tx.exports.save(asked.id, { status: 'expired' }, record?.version ?? 0),
    );
    expect(saved).toBe(3);
    expect(await run(as(other.leagueId), (tx) => tx.exports.findFile(asked.id))).toBeUndefined();
    expect(await run(as(other.leagueId), (tx) => tx.exports.find(asked.id))).toMatchObject({
      status: 'expired',
      fileName: null,
    });
  });

  // T-558: a later run empties the files of the league's exports past their 24 hours, by the
  // job's clock; one still within them, and another league's, are left as they are.
  it("a later run marks this league's exports past their 24 hours expired, no others", async () => {
    const { asked: old } = await exported(other, 'other-5');
    const { asked: theirs } = await exported(demo, 'demo-expiry');
    const hour = 3600_000;
    const build = (leagueId: string, key: string, owner: string, at: Date) =>
      run(as(leagueId), async (tx) => {
        const made = await tx.exports.insert({ accountId: owner, requestKey: key });
        await buildLeagueExport(tx, made.id, at);
        return made;
      });
    // 23 hours on: nothing is past its time, so the earlier export is still ready.
    const fresh = await build(
      other.leagueId,
      'other-6',
      other.ownerId,
      new Date(now.getTime() + 23 * hour),
    );
    expect((await run(as(other.leagueId), (tx) => tx.exports.find(old.id)))?.status).toBe('ready');
    // 24 hours on: the first is expired and its file gone; the 23-hour one is still ready.
    await build(other.leagueId, 'other-7', other.ownerId, new Date(now.getTime() + 24 * hour));
    expect((await run(as(other.leagueId), (tx) => tx.exports.find(old.id)))?.status).toBe(
      'expired',
    );
    expect(await run(as(other.leagueId), (tx) => tx.exports.findFile(old.id))).toBeUndefined();
    expect((await run(as(other.leagueId), (tx) => tx.exports.find(fresh.id)))?.status).toBe(
      'ready',
    );
    // The other league's export, as old, is not this league's to expire.
    expect((await run(as(demo.leagueId), (tx) => tx.exports.find(theirs.id)))?.status).toBe(
      'ready',
    );
  });
});
