// saveSitePages, publishSitePages and readSiteDraft on a stand-in store (Edit site, step
// 2.308); against the real database: the role matrix and the two-league harness.
import { startingDesign } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { Grant, Role } from '../../access/index.ts';
import { leagueId, memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { publishSiteDesign } from './publish-site-design.ts';
import { saveSitePages } from './save-site-pages.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const staff = { leagueId, accountId: staffId, requestId: 'request-2' };
const moved = {
  version: 1 as const,
  pages: {
    home: {
      sections: [
        { id: 'text', type: 'text' as const, options: { body: 'Welcome' } },
        { id: 'banner', type: 'banner' as const, options: {}, hidden: true },
      ],
    },
  },
};

async function withSite(role?: Role) {
  const { db, deps } = memoryLeagues();
  if (role !== undefined) {
    db.state.grants = [
      {
        id: `grant-${role}`,
        accountId: staffId,
        role,
        scope: { type: 'league' },
        grantedByAccountId: ownerId,
        revokedAt: null,
      } satisfies Grant,
    ];
  }
  const design = startingDesign('crest');
  await publishSiteDesign(owner, { startingDesign: 'crest', design, sinceRelease: 0 }, deps);
  return { db, deps };
}

describe('saveSitePages', () => {
  it('keeps the draft, hidden blocks included, and logs who saved it', async () => {
    const { db, deps } = await withSite();
    expect(await saveSitePages(owner, { pages: moved, draftVersion: 1 }, deps)).toEqual({
      ok: true,
      value: null,
    });
    expect(db.state.site?.pagesDraft).toEqual(moved);
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'leagues.save_site_pages',
      targetType: 'site',
    });
    // Saving publishes nothing: the release is still the design's alone.
    expect(db.state.siteReleases.map((r) => r.pages)).toEqual([undefined]);
  });

  it('refuses a save drawn from an older draft, writing nothing (T-949)', async () => {
    const { db, deps } = await withSite();
    // Two admins open the page at version 1; the first saves, so the site moves to 2.
    expect(await saveSitePages(owner, { pages: moved, draftVersion: 1 }, deps)).toMatchObject({
      ok: true,
    });
    const activity = db.state.activity.length;
    const theirs = { version: 1 as const, pages: { awards: { sections: [] } } };
    for (const draftVersion of [1, 3]) {
      expect(await saveSitePages(owner, { pages: theirs, draftVersion }, deps)).toEqual({
        ok: false,
        error: { code: 'changed-since-read' },
      });
    }
    expect(db.state.site?.pagesDraft).toEqual(moved);
    expect(db.state.site?.version).toBe(2);
    expect(db.state.activity).toHaveLength(activity);
    // Drawn afresh at version 2, the second admin's save is kept.
    expect(await saveSitePages(owner, { pages: theirs, draftVersion: 2 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.site?.pagesDraft).toEqual(theirs);
  });

  it('refuses a document its schema does not pass, storing nothing (T-91)', async () => {
    const { db, deps } = await withSite();
    for (const pages of [
      { version: 1, pages: { home: { sections: [{ id: 'x', type: 'team-games', options: {} }] } } },
      { version: 1, pages: { home: { sections: [{ id: 'x', type: 'text', options: {} }] } } },
      {
        version: 1,
        pages: { home: { sections: [{ id: 'x', type: 'leaders', options: { a: 1 } }] } },
      },
      { version: 2 },
    ]) {
      expect(await saveSitePages(owner, { pages, draftVersion: 1 }, deps)).toMatchObject({
        error: { code: 'invalid-input' },
      });
    }
    expect(db.state.site?.pagesDraft).toEqual({ version: 1 });
  });

  it('refuses a document over its size limit (T-946)', async () => {
    const { db, deps } = await withSite();
    const page = (type: 'text') => ({
      sections: Array.from({ length: 40 }, (_, n) => ({
        id: `t${n}`,
        type,
        options: { body: 'x'.repeat(2000) },
      })),
    });
    const big = {
      version: 1,
      pages: { home: page('text'), awards: page('text'), standings: page('text') },
    };
    expect(await saveSitePages(owner, { pages: big, draftVersion: 1 }, deps)).toEqual({
      ok: false,
      error: { code: 'too-large' },
    });
    expect(db.state.site?.pagesDraft).toEqual({ version: 1 });
  });

  it('lets an editor save and refuses a scorekeeper (P4 §4; by hand, not from the declaration)', async () => {
    expect(
      await saveSitePages(
        staff,
        { pages: moved, draftVersion: 1 },
        (await withSite('editor')).deps,
      ),
    ).toMatchObject({ ok: true });
    for (const role of ['scorekeeper', 'scheduler', 'registrar'] as const) {
      const { db, deps } = await withSite(role);
      expect(
        await saveSitePages(staff, { pages: moved, draftVersion: 1 }, deps),
        role,
      ).toMatchObject({
        error: { code: 'not-allowed' },
      });
      expect(db.state.site?.pagesDraft).toEqual({ version: 1 });
    }
  });

  it('refuses in an archived or suspended league, and says a league with no site has none', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { db, deps } = await withSite();
      if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
      expect(await saveSitePages(owner, { pages: moved, draftVersion: 1 }, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    const { deps } = memoryLeagues();
    expect(await saveSitePages(owner, { pages: moved, draftVersion: 1 }, deps)).toMatchObject({
      error: { code: 'no-site' },
    });
  });
});
