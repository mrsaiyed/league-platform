// updateSiteDesignDraft and findSiteDesignDraft (step 2.311, T-959): the draft design and its
// starting design are written only while the site is at the version the caller read, and
// each write moves the version (0020's on_row_update; T-46, T-949); the pages draft is left
// as it was.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, type MadeLeague } from '../schema/schema.test-helper.ts';
import { findSiteDesignDraft } from './find-site-design-draft.ts';
import { findSitePagesDraft } from './find-site-pages-draft.ts';
import { updateSiteDesignDraft } from './update-site-design-draft.ts';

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

const mine = { startingDesign: 'association', design: { version: 1, base: 'light' } };
const theirs = { startingDesign: 'crest-light', design: { version: 1, base: 'dark' } };
const save = (league: MadeLeague, draft: typeof mine, version: number) =>
  withTransaction(db, { leagueId: league.leagueId }, (scope) =>
    updateSiteDesignDraft(scope, draft, version),
  );
const read = (league: MadeLeague) =>
  withTransaction(db, { leagueId: league.leagueId }, findSiteDesignDraft);

describe('updateSiteDesignDraft', () => {
  it('saves at the version read, moves the version, refuses the older one, keeps the pages', async () => {
    expect(await read(a)).toEqual({
      design: { version: 1 },
      startingDesign: 'crest',
      version: 1,
    });
    expect(await save(a, mine, 1)).toBe(true);
    expect(await read(a)).toEqual({ ...mine, version: 2 });
    expect(await save(a, theirs, 1)).toBe(false);
    expect(await read(a)).toEqual({ ...mine, version: 2 });
    expect(await save(a, theirs, 2)).toBe(true);
    expect(await read(a)).toEqual({ ...theirs, version: 3 });
    expect(
      (await withTransaction(db, { leagueId: a.leagueId }, findSitePagesDraft))?.pages,
    ).toEqual({ version: 1 });
  });

  it('writes nothing for a league with no site', async () => {
    expect(await save(none, mine, 1)).toBe(false);
    expect(await read(none)).toBeUndefined();
  });
});
