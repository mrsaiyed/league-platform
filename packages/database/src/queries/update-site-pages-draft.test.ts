// updateSitePagesDraft writes the draft only while the site is at the version the editor
// read, and each write moves the version (0020's on_row_update; T-46, T-949): a second
// admin's save in between is refused, never silently overwritten.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, type MadeLeague } from '../schema/schema.test-helper.ts';
import { findSitePagesDraft } from './find-site-pages-draft.ts';
import { updateSitePagesDraft } from './update-site-pages-draft.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let a: MadeLeague;
let none: MadeLeague;

beforeAll(async () => {
  pglite = await freshSchema();
  a = await newLeague(pglite);
  none = await newLeague(pglite);
  const { rows } = await pglite.query<{ id: string }>(
    `insert into site_releases (league_id, number, starting_design, design, published_by_account_id)
     values ($1, 1, 'crest', '{"version": 1}'::jsonb, $2) returning id`,
    [a.leagueId, a.ownerId],
  );
  await pglite.query(
    `insert into sites (league_id, starting_design, design_draft, published_release_id)
     values ($1, 'crest', '{"version": 1}'::jsonb, $2)`,
    [a.leagueId, rows[0]?.id],
  );
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const mine = { version: 1, pages: { home: { sections: [] } } };
const theirs = { version: 1, pages: { awards: { sections: [] } } };
const save = (
  league: MadeLeague,
  pages: Parameters<typeof updateSitePagesDraft>[1],
  version: number,
) =>
  withTransaction(db, { leagueId: league.leagueId }, (scope) =>
    updateSitePagesDraft(scope, pages, version),
  );
const read = (league: MadeLeague) =>
  withTransaction(db, { leagueId: league.leagueId }, findSitePagesDraft);

describe('updateSitePagesDraft', () => {
  it('saves at the version read, moves the version, and refuses the older one', async () => {
    expect(await read(a)).toEqual({ pages: { version: 1 }, version: 1 });
    expect(await save(a, mine, 1)).toBe(true);
    expect(await read(a)).toEqual({ pages: mine, version: 2 });
    // A second admin drew the page at version 1: their save is refused, nothing written.
    expect(await save(a, theirs, 1)).toBe(false);
    expect(await read(a)).toEqual({ pages: mine, version: 2 });
    expect(await save(a, theirs, 2)).toBe(true);
    expect(await read(a)).toEqual({ pages: theirs, version: 3 });
  });

  it('writes nothing for a league with no site', async () => {
    expect(await save(none, mine, 1)).toBe(false);
    expect(await read(none)).toBeUndefined();
  });
});
