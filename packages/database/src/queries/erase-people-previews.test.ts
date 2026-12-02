// erasePeoplePreviews (step 2.75 fix 1): a people preview older than its lifetime, or every
// one when asked, loses its rows; one applied, a fixtures import and another league's
// preview are never touched.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { erasePeoplePreviews } from './erase-people-previews.ts';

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

const row = { rowNumber: 2, firstName: 'Ann', lastName: 'Lee', birthDate: '2012-01-01' };

async function preview(
  leagueId: string,
  seasonId: string,
  accountId: string,
  kind: 'people' | 'fixtures',
  status: 'ready' | 'applied' | 'reading',
  hoursAgo: number,
): Promise<string> {
  const report =
    status === 'reading'
      ? { version: 1, upload: 'First name,Last name,Birth date\nAnn,Lee,2012-01-01' }
      : { version: 1, people: true, rows: [row], rowsRead: 1 };
  return (
    await one<{ id: string }>(
      pglite,
      `insert into imports (league_id, season_id, kind, status, account_id, report, applied_at, created_at)
       values ($1, $2, $3, $4, $5, $6, case when $4 = 'applied' then now() end,
         now() - make_interval(hours => $7)) returning id`,
      [leagueId, seasonId, kind, status, accountId, JSON.stringify(report), hoursAgo],
    )
  ).id;
}

const stored = async (id: string) =>
  one<{ status: string; report: string }>(
    pglite,
    'select status, report::text as report from imports where id = $1',
    [id],
  );

describe('erasePeoplePreviews', () => {
  it('erases a preview past its lifetime, and only those', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const season = await newSeason(pglite, L, league.defaultProgramId);
    const old = await preview(L, season, league.ownerId, 'people', 'ready', 25);
    const fresh = await preview(L, season, league.ownerId, 'people', 'ready', 1);
    const fixtures = await preview(L, season, league.ownerId, 'fixtures', 'ready', 25);
    const other = await newLeague(pglite);
    const otherSeason = await newSeason(pglite, other.leagueId, other.defaultProgramId);
    const theirs = await preview(other.leagueId, otherSeason, other.ownerId, 'people', 'ready', 25);
    const n = await withTransaction(db, { leagueId: L }, (scope) =>
      erasePeoplePreviews(scope, 'older-than-lifetime'),
    );
    expect(n).toBe(1);
    const gone = await stored(old);
    expect(gone.status).toBe('failed');
    expect(gone.report).not.toContain('Lee');
    expect(gone.report).not.toContain('2012');
    expect(gone.report).toContain('"expired": true');
    for (const kept of [fresh, fixtures, theirs])
      expect((await stored(kept)).report).toContain('Lee');
  });

  it('erases every preview when asked, never an applied one or another league', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const season = await newSeason(pglite, L, league.defaultProgramId);
    const fresh = await preview(L, season, league.ownerId, 'people', 'ready', 1);
    const applied = await preview(L, season, league.ownerId, 'people', 'applied', 1);
    const other = await newLeague(pglite);
    const otherSeason = await newSeason(pglite, other.leagueId, other.defaultProgramId);
    const theirs = await preview(other.leagueId, otherSeason, other.ownerId, 'people', 'ready', 1);
    await withTransaction(db, { leagueId: L }, (scope) => erasePeoplePreviews(scope, 'all'));
    expect((await stored(fresh)).report).not.toContain('Lee');
    expect((await stored(applied)).status).toBe('applied');
    expect((await stored(theirs)).report).toContain('Lee');
  });

  it('erases an upload still waiting to be read (fix 3): past its lifetime, and all of them', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const season = await newSeason(pglite, L, league.defaultProgramId);
    const old = await preview(L, season, league.ownerId, 'people', 'reading', 25);
    const fresh = await preview(L, season, league.ownerId, 'people', 'reading', 1);
    const fixtures = await preview(L, season, league.ownerId, 'fixtures', 'reading', 25);
    expect(
      await withTransaction(db, { leagueId: L }, (scope) =>
        erasePeoplePreviews(scope, 'older-than-lifetime'),
      ),
    ).toBe(1);
    expect(await stored(old)).toMatchObject({ status: 'failed' });
    expect((await stored(old)).report).not.toContain('Lee');
    expect((await stored(fresh)).report).toContain('Lee');
    await withTransaction(db, { leagueId: L }, (scope) => erasePeoplePreviews(scope, 'all'));
    expect((await stored(fresh)).report).not.toContain('Lee');
    expect((await stored(fixtures)).status).toBe('reading');
  });
});
