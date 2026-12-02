// findPublishedPages reads the pages of the scope's league's latest site release, inside
// the league fence, and nothing of another league's (step 2.307, T-937).
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withUnfencedScope } from '../db/db.test-helper.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, type MadeLeague } from '../schema/schema.test-helper.ts';
import { findPublishedPages } from './find-published-pages.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let a: MadeLeague;
let b: MadeLeague;
let none: MadeLeague;
let plain: MadeLeague;

const release = (league: MadeLeague, number: number, pages?: object) =>
  pglite.query(
    pages === undefined
      ? `insert into site_releases (league_id, number, starting_design, design, published_by_account_id)
         values ($1, $2, 'crest', '{"version": 1}'::jsonb, $3)`
      : `insert into site_releases (league_id, number, starting_design, design, published_by_account_id, pages)
         values ($1, $2, 'crest', '{"version": 1}'::jsonb, $3, $4::jsonb)`,
    pages === undefined
      ? [league.leagueId, number, league.ownerId]
      : [league.leagueId, number, league.ownerId, JSON.stringify(pages)],
  );

beforeAll(async () => {
  pglite = await freshSchema();
  a = await newLeague(pglite);
  b = await newLeague(pglite);
  none = await newLeague(pglite);
  plain = await newLeague(pglite);
  await release(a, 1, { version: 1, mark: 'a-first' });
  await release(a, 2, { version: 1, mark: 'a-latest' });
  // B's release is numbered past A's, so a read that forgot its league would find it.
  await release(b, 7, { version: 1, mark: 'b-only' });
  // A release written as every release was before this step: its pages are the empty document.
  await release(plain, 1);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

describe('findPublishedPages', () => {
  it("reads the league's latest release's pages, and only its own league's", async () => {
    expect(await withTransaction(db, { leagueId: a.leagueId }, findPublishedPages)).toEqual({
      number: 2,
      pages: { version: 1, mark: 'a-latest' },
    });
    expect(
      await withTransaction(db, { leagueId: b.leagueId }, findPublishedPages, {
        snapshot: 'page',
      }),
    ).toEqual({ number: 7, pages: { version: 1, mark: 'b-only' } });
    expect(await withTransaction(db, { leagueId: plain.leagueId }, findPublishedPages)).toEqual({
      number: 1,
      pages: { version: 1 },
    });
  });

  it('finds nothing for a league with no release, even past the fence', async () => {
    expect(await withTransaction(db, { leagueId: none.leagueId }, findPublishedPages)).toBe(
      undefined,
    );
    // Past row-level security only its own league filter keeps the others out.
    expect(await withUnfencedScope(db, none.leagueId, findPublishedPages)).toBeUndefined();
    expect(await withUnfencedScope(db, a.leagueId, findPublishedPages)).toMatchObject({
      number: 2,
    });
  });

  it("a new site's pages draft is the empty document, and the database refuses one that is not a document", async () => {
    await pglite.query(
      `insert into sites (league_id, starting_design, design_draft) values ($1, 'crest', '{"version": 1}'::jsonb)`,
      [a.leagueId],
    );
    const kept = await pglite.query<{ pages_draft: unknown }>(
      'select pages_draft from sites where league_id = $1',
      [a.leagueId],
    );
    expect(kept.rows).toEqual([{ pages_draft: { version: 1 } }]);
    await expect(
      pglite.query(`update sites set pages_draft = '[]'::jsonb where league_id = $1`, [a.leagueId]),
    ).rejects.toThrow(/sites_pages_draft_document/);
    await expect(
      pglite.query(
        `update sites set pages_draft = jsonb_build_object('version', 1, 'x', repeat('y', 1048577)) where league_id = $1`,
        [a.leagueId],
      ),
    ).rejects.toThrow(/sites_pages_draft_size/);
  });
});
